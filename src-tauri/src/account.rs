//! The Marpora Cloud sign-in token, kept in the operating system's credential
//! store (macOS Keychain, Windows Credential Manager, Linux Secret Service).
//! It never touches local storage or a file the webview can read.

use keyring::{Entry, Error};

const SERVICE: &str = "com.marpora.editor";
const USER: &str = "marpora-cloud";

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, USER).map_err(|e| e.to_string())
}

/// Tokens issued by the service: 32 random bytes in unpadded base64url.
fn valid_token(token: &str) -> bool {
    (40..=64).contains(&token.len())
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[tauri::command]
pub fn account_token_get() -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(token) if valid_token(&token) => Ok(Some(token)),
        // Something else under our name: treat as signed out.
        Ok(_) | Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn account_token_set(token: String) -> Result<(), String> {
    if !valid_token(&token) {
        return Err("Invalid sign-in token.".into());
    }
    entry()?.set_password(&token).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn account_token_delete() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::valid_token;

    #[test]
    fn accepts_only_service_tokens() {
        assert!(valid_token(&"a".repeat(43)));
        assert!(valid_token("LKOx69hWY28BusTs7nP3-_abcdefghijklmnopqrstu"));
        assert!(!valid_token("short"));
        assert!(!valid_token(&"a".repeat(65)));
        assert!(!valid_token(&format!("{}\n", "a".repeat(42))));
        assert!(!valid_token(&"a/b+c=".repeat(8)));
    }
}
