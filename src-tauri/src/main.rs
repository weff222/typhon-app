#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        use std::env;
        use std::process::Command;
        if env::var_os("WAYLAND_DISPLAY").is_some()
            && env::var_os("GDK_BACKEND").is_none()
            && env::var_os("TYPHON_X11_RELAUNCH").is_none()
        {
            if let Ok(exe) = env::current_exe() {
                let status = Command::new(exe)
                    .env("GDK_BACKEND", "x11")
                    .env("TYPHON_X11_RELAUNCH", "1")
                    .status();
                if let Ok(status) = status {
                    std::process::exit(status.code().unwrap_or(0));
                }
            }
        }
    }
    typhon_lib::run()
}
