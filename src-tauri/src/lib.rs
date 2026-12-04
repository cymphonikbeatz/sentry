pub mod constants;

#[tauri::command]
fn read_image_bytes(path: String) -> Result<Vec<u8>, String> {
    std::fs::read(&path).map_err(|e| format!("Failed to read image at '{}': {}", path, e))
}

#[tauri::command]
fn log_telemetry(payload: String) {
    println!("[TAURI_TELEMETRY] {}", payload);
    // Also save to a local telemetry file for verification
    let _ = std::fs::write("tauri_telemetry.json", &payload);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_image_bytes, log_telemetry])
        .run(tauri::generate_context!())
        .expect("error while running circe application");
}

