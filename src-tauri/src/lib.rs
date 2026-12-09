mod claude;
mod config;
mod deps;
mod gh;
mod harness;
mod process;
mod store;
mod window;
mod worktree;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Work out the tools' PATH while the window opens; asking the login shell can take a moment.
    #[cfg(unix)]
    std::thread::spawn(|| {
        process::tool_path();
    });
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::new().with_denylist(&["settings"]).build())
        .manage(claude::Runs::default())
        .manage(config::ConfigState::default())
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if let Some(main) = tauri::Manager::get_webview_window(app, "main") {
                window::route_pinch(&main);
            }
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config::set_config,
            config::tool_status,
            gh::list_review_requests,
            gh::list_orgs,
            gh::list_my_prs,
            gh::submit_review,
            gh::last_review,
            gh::linked_issues,
            gh::review_threads,
            gh::update_pr_body,
            gh::reply_to_thread,
            gh::resolve_thread,
            gh::file_at,
            gh::pr_details,
            gh::pr_diff,
            gh::pr_body_html,
            gh::private_pr_image,
            worktree::prepare_worktree,
            worktree::diff_since,
            worktree::search_worktree,
            deps::blast_radius,
            claude::claude_run,
            claude::claude_cancel,
            store::sessions_load,
            store::session_save,
            store::session_delete,
            store::sessions_clear,
            window::enable_mica,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
