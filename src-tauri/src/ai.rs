//! AI extension point.
//!
//! v1 ships no AI features. These traits keep the seam where a future provider
//! can plug in without touching the canvas data model or the UI's data flow.
//! Model credentials and network access must stay on the main-process side.

#![allow(dead_code)]

/// A suggestion for how two files on the canvas relate.
pub struct SuggestedLink {
    pub source_path: String,
    pub target_path: String,
    pub label: String,
}

/// Everything described or linked between files goes through this seam.
pub trait AiProvider: Send + Sync {
    /// Stable identifier shown in future diagnostics (e.g. `noop`).
    fn name(&self) -> &'static str;

    /// Suggest a short description for a file from its path and contents.
    fn suggest_description(&self, path: &str) -> Result<String, String>;

    /// Suggest relationships (labeled links) among files that live on one canvas.
    fn suggest_links(&self, paths: &[String]) -> Result<Vec<SuggestedLink>, String>;
}

/// The v1 provider: does nothing and reports that AI is not configured.
pub struct NoopAiProvider;

impl AiProvider for NoopAiProvider {
    fn name(&self) -> &'static str {
        "noop"
    }

    fn suggest_description(&self, _path: &str) -> Result<String, String> {
        Err("AI is not configured".to_string())
    }

    fn suggest_links(&self, _paths: &[String]) -> Result<Vec<SuggestedLink>, String> {
        Err("AI is not configured".to_string())
    }
}

/// The provider the app uses today. Future providers can be swapped here.
pub fn default_provider() -> Box<dyn AiProvider> {
    Box::new(NoopAiProvider)
}
