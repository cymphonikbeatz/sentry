# Adding a New Effect to Sentry

This guide outlines the standard workflow for introducing a new effect into Sentry. By leveraging the schema-driven settings architecture, adding a new effect requires zero UI boilerplate unless a specialized interactive widget (like a 2D coordinate pad or tone curve spline) is specifically required.

---

## Architecture Overview

Effects in Sentry are fully modular and declared through the effect registry:
1. **Effect Implementation** (`src/effects/<category>/<effectName>.ts`): Implements `EffectDefinition<TParams>` with WebGL2 shader pipelines, default parameters, and a declarative `paramSchema`.
2. **Registry Registration** (`src/effects/registry.ts`): Registers the effect into `EFFECT_REGISTRY` so it appears in layer menus, stores, and serialization pipelines.
3. **Inspector UI Generation** (`src/ui/ControlRenderer.tsx`): Automatically constructs responsive inspector controls from the effect's `paramSchema` items without touching `SettingsPanel.tsx`.
4. **Custom Widgets** (Optional): Extracted standalone components (e.g. `CoordinatePad2D`, `CurvesEditor`) registered in `src/ui/widgetRegistry.ts` (`CUSTOM_WIDGETS`) or via `customSettingsComponent`.
5. **GPU Golden Self-Tests** (Standing Rule 11): Deterministic WebGL golden characterization test ensuring consistent pixel rendering across GPU architectures.

---

## 1. Defining the Effect Class

Create your effect under the appropriate category folder in `src/effects/` (e.g. `src/effects/color/`, `src/effects/focus/`, `src/effects/light/`, `src/effects/pixel/`, `src/effects/text/`, `src/effects/texture/`, `src/effects/tone/`).

```typescript
// src/effects/myCategory/myEffect.ts
import { EffectDefinition, EffectRenderContext, ParamSchemaItem } from '../registry';
import { createProgram, drawFullscreenQuad } from '../../gl';

export interface MyEffectParams {
  readonly kind: 'my_effect';
  amount: number;
  mode: 'fast' | 'precise';
  tintColor: string;
  enableGlow: boolean;
  glowSpread?: number;
}

const MY_EFFECT_VS = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  v_texCoord = a_texCoord;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const MY_EFFECT_FS = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_source;
uniform float u_amount;
// uniforms...
void main() {
  vec4 color = texture(u_source, v_texCoord);
  fragColor = color;
}
`;

export class MyEffect implements EffectDefinition<MyEffectParams> {
  readonly id = 'my_effect';
  readonly category = 'COLOR' as const;
  readonly label = 'My Effect';
  readonly description = 'Brief description of the effect transformation';

  readonly defaultParams: MyEffectParams = {
    kind: 'my_effect',
    amount: 0.5,
    mode: 'fast',
    tintColor: '#3b82f6',
    enableGlow: false,
    glowSpread: 0.2,
  };

  readonly paramSchema: readonly ParamSchemaItem[] = [
    {
      type: 'slider',
      key: 'amount',
      label: 'Effect Amount',
      min: 0.0,
      max: 1.0,
      step: 0.01,
      default: 0.5,
    },
    {
      type: 'select',
      key: 'mode',
      label: 'Render Mode',
      options: [
        { label: 'Fast Preview', value: 'fast' },
        { label: 'Precise Quality', value: 'precise' },
      ],
      default: 'fast',
    },
    {
      type: 'color',
      key: 'tintColor',
      label: 'Tint Color',
      default: '#3b82f6',
    },
    {
      type: 'toggle',
      key: 'enableGlow',
      label: 'Enable Glow Pass',
      default: false,
    },
    {
      type: 'slider',
      key: 'glowSpread',
      label: 'Glow Spread',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      default: 0.2,
      // Conditionally visible only when enableGlow is true:
      visibleIf: (params) => Boolean(params.enableGlow),
    },
  ];

  private program: WebGLProgram | null = null;

  init(gl: WebGL2RenderingContext): void {
    if (this.program) return;
    this.program = createProgram(gl, MY_EFFECT_VS, MY_EFFECT_FS);
  }

  render(context: EffectRenderContext, params: MyEffectParams): void {
    const { gl, quad, sourceTexture, targetFramebuffer, width, height } = context;
    if (!this.program) this.init(gl);
    if (!this.program) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFramebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);

    // Set uniforms from params
    drawFullscreenQuad(gl, quad);
  }

  dispose(): void {
    // Clean up WebGLProgram if needed
  }
}
```

---

## 2. Supported ParamSchema Types

`ControlRenderer.tsx` natively handles the following parameter schemas:

| Schema Type | Interface | Rendered Control | Key Properties |
|-------------|-----------|------------------|----------------|
| `slider` | `SliderParamSchema` | Numeric input + range slider + wheel scrub | `min`, `max`, `step`, `default`, `unit?`, `isSpatial?` |
| `toggle` | `ToggleParamSchema` | Boolean checkbox switch | `label`, `default` |
| `select` | `SelectParamSchema` | Dropdown select | `options: Array<{label, value}>`, `default` |
| `color` | `ColorParamSchema` | HTML color input + hex label | `default` (hex string) |
| `vec2` | `Vec2ParamSchema` | Dual numeric inputs (X, Y) | `min`, `max`, `step`, `default: {x, y}` |
| `segmented` | `SegmentedParamSchema` | Segmented button group | `options: Array<{label, value}>`, `default` |
| `group` | `GroupParamSchema` | Titled collapsible/grouped sub-controls | `children: readonly ParamSchemaItem[]` |
| `line` | `LineParamSchema` | Multi-point polyline segment editor | `default: LineSegment[]` |
| `image` | `ImageParamSchema` | Secondary photo texture loader | `imageAssetKey: string` |

### Conditional Visibility

To show or hide a control dynamically based on other parameter values:
1. **`visibleIf: (params: any) => boolean`**: Recommended for arbitrary logic (e.g. `visibleIf: (p) => p.drawBackground && p.mode === 'retro'`).
2. **`dependsOn: { param: string, value: any }`**: Simple equality check on a parent parameter.

Example:
```typescript
{
  type: 'slider',
  key: 'blurRadius',
  label: 'Background Blur',
  min: 0,
  max: 20,
  step: 1,
  default: 5,
  visibleIf: (params) => Boolean(params.drawBackground),
}
```

---

## 3. Registering the Effect

Add your effect to `src/effects/registry.ts`:

```typescript
import { MyEffect } from './myCategory/myEffect';

// 1. Add instance to EFFECT_REGISTRY map:
export const EFFECT_REGISTRY: Record<string, EffectDefinition<any>> = {
  // ... existing effects
  my_effect: new MyEffect(),
};

// 2. Export singleton / helper if needed
export const myEffect = EFFECT_REGISTRY.my_effect as MyEffect;
```

Update `src/layers/types.ts` if a union type for `EffectParams` or `Layer` is maintained.

---

## 4. Custom Widgets (When & How)

### When to Use a Custom Widget
Only extract a custom widget if the effect requires an interactive canvas, graphical curve editor, or non-schema UI:
- **`CurvesEditor`**: Interactive Bezier/monotonic spline canvas with draggable control points.
- **`CoordinatePad2D`**: Interactive 2D coordinate grid with draggable pin (e.g. Vignette center point).
- **`LayerMaskSettings`**: Dedicated mask painting toolbar, invert toggle, feather, and density controls.

### How to Attach a Custom Widget
- **Standard Effects (No custom widget needed)**: 90%+ of effects use declarative `paramSchema` and require **ZERO edits to `SettingsPanel.tsx`, `widgetRegistry.ts`, or `ControlRenderer.tsx`**.
- **Effects with Custom Widgets**: If an effect requires a bespoke interactive React widget (like `CurvesEditor` or `CoordinatePad2D`), it is registered directly in the `CUSTOM_WIDGETS` dictionary in `src/ui/widgetRegistry.ts`:
```typescript
// In src/ui/widgetRegistry.ts
export const CUSTOM_WIDGETS: Record<string, React.ComponentType<any>> = {
  curves: CurvesSettings,
  vignette: VignetteSettings,
  my_effect: MyCustomSettingsWidget, // Add 1 line here
};
```
*Note*: Do NOT import React components into pure WebGL effect shader definitions (`src/effects/**/*.ts`), as this introduces circular dependency cycles (`shader -> component -> store -> registry -> shader`). Registering in `src/ui/widgetRegistry.ts` keeps WebGL rendering cleanly decoupled from React UI without inflating `SettingsPanel.tsx`. No changes to `SettingsPanel.tsx` or `ControlRenderer.tsx` are required.

---

## 5. Adding the GPU Golden Test (Rule 11)

Every effect must have an automated WebGL golden self-test in `src/gl/__tests__/gpuSelfTest.test.ts` or `scripts/run_gpu_self_test.mjs`.

1. Run the effect with a deterministic fixed seed and sample texture.
2. Sample pixel values at representative coordinate anchors:
   ```typescript
   it('renders my_effect deterministically', () => {
     const effect = new MyEffect();
     effect.init(gl);
     effect.render(renderContext, effect.defaultParams);

     const pixel = readPixel(gl, centerX, centerY);
     expect(pixel).toMatchPixel([128, 64, 200, 255], { tolerance: 1 });
   });
   ```
3. Run `npm run verify:gpu` to validate that the golden test passes cleanly.

---

## 6. Verification Checklist

Before opening a pull request with a new effect:

- [ ] **TypeScript Check**: `tsc --noEmit` passes with 0 type errors.
- [ ] **Unit & Characterization Tests**: `npm run test` passes across all test suites.
- [ ] **Characterization Snapshots**: Update characterization tests if schema keys changed intentionally.
- [ ] **GPU Golden Self-Test**: `npm run verify:gpu` passes with 0 pixel delta violations.
- [ ] **Zero Unused Imports**: No circular dependencies between shaders and UI components.
- [ ] **Lines of Code Governance**: `src/ui/SettingsPanel.tsx` remains strictly under 300 lines.
- [ ] **Full Verify**: `npm run verify` exits cleanly with code 0.
