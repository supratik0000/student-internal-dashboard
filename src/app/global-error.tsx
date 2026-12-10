"use client";

// Shown when the root layout itself fails, so it has its own document and no app styles.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "20vh 16px", color: "#0f172a" }}>
        <title>Something went wrong</title>
        <h1 style={{ fontSize: 24, fontWeight: 600 }}>Something went wrong</h1>
        <p style={{ color: "#64748b", fontSize: 14 }}>The app could not load. Please try again in a moment.</p>
        <button type="button" onClick={() => retry()} style={{ marginTop: 16, padding: "8px 16px", fontSize: 14, cursor: "pointer" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
