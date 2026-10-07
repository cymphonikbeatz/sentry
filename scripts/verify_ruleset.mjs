import postcss from 'postcss';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

function normalizeDecl(decl) {
  return `${decl.prop.trim().toLowerCase()}: ${decl.value.trim().replace(/\s+/g, ' ')}`;
}

function normalizeSelector(sel) {
  return sel.trim().replace(/\s+/g, ' ');
}

function calculateSpecificity(selector) {
  // Returns tuple [A, B, C]
  // A: IDs (#id)
  // B: classes (.class), attributes ([attr]), pseudo-classes (:hover)
  // C: type selectors (div), pseudo-elements (::before)
  let a = 0, b = 0, c = 0;
  let s = selector;

  // Pseudo-elements
  s = s.replace(/::[a-zA-Z0-9_-]+/g, () => { c++; return ' '; });
  // IDs
  s = s.replace(/#[a-zA-Z0-9_-]+/g, () => { a++; return ' '; });
  // Classes
  s = s.replace(/\.[a-zA-Z0-9_-]+/g, () => { b++; return ' '; });
  // Attributes
  s = s.replace(/\[[^\]]+\]/g, () => { b++; return ' '; });
  // Pseudo-classes (excluding :not, :is, :where - standard ones used in repo)
  s = s.replace(/:[a-zA-Z0-9_-]+(\([^)]*\))?/g, () => { b++; return ' '; });
  // Type elements
  const words = s.match(/[a-zA-Z0-9_-]+/g);
  if (words) {
    c += words.length;
  }
  return { a, b, c, score: a * 10000 + b * 100 + c };
}

function parseCssRules(cssText, sourceName) {
  const root = postcss.parse(cssText);
  const rules = [];
  const atRules = [];

  root.walk(node => {
    if (node.type === 'rule') {
      if (node.parent && node.parent.type === 'atrule' && node.parent.name === 'keyframes') {
        return; // Keyframe keyframes handled separately
      }
      const rawSelectors = node.selector.split(',').map(s => s.trim()).filter(Boolean);
      const decls = [];
      const declMap = new Map();
      node.walkDecls(d => {
        const norm = normalizeDecl(d);
        decls.push(norm);
        declMap.set(d.prop.trim().toLowerCase(), d.value.trim());
      });
      decls.sort();

      for (const sel of rawSelectors) {
        rules.push({
          sourceName,
          selector: normalizeSelector(sel),
          decls,
          declMap,
          declString: decls.join('; '),
          specificity: calculateSpecificity(sel)
        });
      }
    } else if (node.type === 'atrule') {
      if (node.name === 'keyframes' || node.name === 'media') {
        atRules.push({
          name: node.name,
          params: node.params.trim(),
          body: node.toString().replace(/\s+/g, ' ').trim()
        });
      }
    }
  });

  return { rules, atRules };
}

export function runRuleSetCheck() {
  console.log('=== CHECK 4: RULE-SET CHECK & EQUAL SPECIFICITY CASCADE ANALYSIS ===\n');

  // 1. Parse original index.css from baseline commit 9864e36
  const origCssText = execSync('git show 9864e36:src/index.css').toString('utf8');
  const origParsed = parseCssRules(origCssText, 'original index.css');

  // 2. Parse new split CSS files in bundle load order
  const newFiles = [
    'src/styles/tokens.css',
    'src/index.css',
    'src/ui/MenuBar.css',
    'src/ui/TopBar.css',
    'src/ui/Splitter.css',
    'src/ui/Sidebar.css',
    'src/ui/LayersPanel.css',
    'src/ui/SettingsPanel.css',
    'src/ui/Canvas.css',
    'src/ui/TransformOverlay.css',
    'src/ui/Modals.css'
  ];

  const newRules = [];
  const newAtRules = [];
  for (const f of newFiles) {
    if (fs.existsSync(f)) {
      const content = fs.readFileSync(f, 'utf8');
      const p = parseCssRules(content, f);
      newRules.push(...p.rules);
      newAtRules.push(...p.atRules);
    }
  }

  console.log(`Original baseline CSS: ${origParsed.rules.length} rule selectors, ${origParsed.atRules.length} @-rules.`);
  console.log(`New split CSS:        ${newRules.length} rule selectors, ${newAtRules.length} @-rules.\n`);

  // Assert multiset of rules
  const origMap = new Map();
  for (const r of origParsed.rules) {
    const key = `${r.selector} { ${r.declString} }`;
    origMap.set(key, (origMap.get(key) || 0) + 1);
  }

  const newMap = new Map();
  for (const r of newRules) {
    const key = `${r.selector} { ${r.declString} }`;
    newMap.set(key, (newMap.get(key) || 0) + 1);
  }

  const missingFromNew = [];
  for (const [key, count] of origMap) {
    const newCount = newMap.get(key) || 0;
    if (count > newCount) {
      missingFromNew.push({ rule: key, expected: count, actual: newCount });
    }
  }

  const extraInNew = [];
  for (const [key, count] of newMap) {
    const origCount = origMap.get(key) || 0;
    if (count > origCount) {
      extraInNew.push({ rule: key, actual: count, expected: origCount });
    }
  }

  console.log('--- Multiset Comparison ---');
  console.log(`Rules in original missing from new: ${missingFromNew.length}`);
  if (missingFromNew.length > 0) {
    for (const m of missingFromNew) console.log(`  MISSING: ${m.rule}`);
  }

  console.log(`Extra rules in new not in original: ${extraInNew.length}`);
  if (extraInNew.length > 0) {
    for (const e of extraInNew) console.log(`  EXTRA: ${e.rule}`);
  }

  // Keyframes and @media comparison
  const origAtMap = new Map();
  for (const a of origParsed.atRules) {
    origAtMap.set(a.body, (origAtMap.get(a.body) || 0) + 1);
  }
  const newAtMap = new Map();
  for (const a of newAtRules) {
    newAtMap.set(a.body, (newAtMap.get(a.body) || 0) + 1);
  }
  let atRulesMatch = true;
  for (const [body, count] of origAtMap) {
    if ((newAtMap.get(body) || 0) !== count) atRulesMatch = false;
  }
  for (const [body, count] of newAtMap) {
    if ((origAtMap.get(body) || 0) !== count) atRulesMatch = false;
  }
  console.log(`At-rules (@keyframes, @media) identical: ${atRulesMatch}`);

  // 3. Equal Specificity Relative Order Analysis
  console.log('\n--- Equal Specificity Pairs Setting Same Property on Same Elements ---');
  
  // Find all pairs of rules in original index.css that have equal specificity and overlap
  // We determine overlap by checking if selectors target the same base class or tag
  function extractTargetElement(sel) {
    // Return primary target subject (e.g. tag or class)
    const parts = sel.split(/[\s>+~]+/);
    const last = parts[parts.length - 1];
    return last;
  }

  const equalSpecificityPairs = [];
  
  for (let i = 0; i < origParsed.rules.length; i++) {
    const r1 = origParsed.rules[i];
    for (let j = i + 1; j < origParsed.rules.length; j++) {
      const r2 = origParsed.rules[j];
      if (r1.specificity.score === r2.specificity.score) {
        // Check if targets match
        const t1 = extractTargetElement(r1.selector);
        const t2 = extractTargetElement(r2.selector);
        if (t1 === t2 || r1.selector === r2.selector) {
          // Check shared properties
          const sharedProps = [];
          for (const [prop, val] of r1.declMap) {
            if (r2.declMap.has(prop)) {
              sharedProps.push(prop);
            }
          }
          if (sharedProps.length > 0) {
            // Find positions in new load order
            const newIndex1 = newRules.findIndex(nr => nr.selector === r1.selector && nr.declString === r1.declString);
            const newIndex2 = newRules.findIndex(nr => nr.selector === r2.selector && nr.declString === r2.declString);
            const origOrderPreserved = (newIndex1 < newIndex2);
            equalSpecificityPairs.push({
              r1Selector: r1.selector,
              r2Selector: r2.selector,
              sharedProps,
              origOrder: `${i} < ${j}`,
              newOrder: `${newIndex1} < ${newIndex2}`,
              orderPreserved: origOrderPreserved
            });
          }
        }
      }
    }
  }

  console.log(`Found ${equalSpecificityPairs.length} pairs of rules with equal specificity setting the same property on the same element.`);
  let allOrdersPreserved = true;
  for (const pair of equalSpecificityPairs) {
    const status = pair.orderPreserved ? 'PRESERVED' : 'CHANGED';
    if (!pair.orderPreserved) allOrdersPreserved = false;
    console.log(`  [${status}] "${pair.r1Selector}" (idx ${pair.newOrder.split(' < ')[0]}) vs "${pair.r2Selector}" (idx ${pair.newOrder.split(' < ')[1]}) on props: [${pair.sharedProps.join(', ')}]`);
  }

  console.log(`\nAll relative cascade orders preserved: ${allOrdersPreserved}`);

  const result = {
    missingCount: missingFromNew.length,
    extraCount: extraInNew.length,
    multisetIdentical: missingFromNew.length === 0 && extraInNew.length === 0 && atRulesMatch,
    atRulesIdentical: atRulesMatch,
    equalSpecificityPairsCount: equalSpecificityPairs.length,
    allOrdersPreserved,
    missingFromNew,
    extraInNew,
    equalSpecificityPairs
  };

  return result;
}

if (process.argv[1] && process.argv[1].endsWith('verify_ruleset.mjs')) {
  const res = runRuleSetCheck();
  if (!res.multisetIdentical || !res.allOrdersPreserved) {
    process.exit(1);
  }
}
