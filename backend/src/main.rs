use std::{env, error::Error, net::SocketAddr};

use d4rkf0rge_api::{app, AppState};
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let host = env::var("API_HOST").unwrap_or_else(|_| "127.0.0.1".to_owned());
    let port: u16 = env::var("API_PORT")
        .unwrap_or_else(|_| "8080".to_owned())
        .parse()?;
    let address = SocketAddr::new(host.parse()?, port);
    let database_url = env::var("DATABASE_URL")?;
    let mcp_token = env::var("MCP_API_TOKEN").ok();
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&database_url)
        .await?;
    sqlx::migrate!("../database/migrations").run(&pool).await?;

    let listener = TcpListener::bind(address).await?;

    tracing::info!(%address, "D4RKF0RGE API listening");
    axum::serve(listener, app(AppState::new(pool).with_mcp_token(mcp_token)))
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

async fn shutdown_signal() {
    if let Err(error) = tokio::signal::ctrl_c().await {
        tracing::error!(%error, "failed to listen for shutdown signal");
    }
    tracing::info!("shutdown signal received");
}
