"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: "24px",
            background: "#f8fafc",
            color: "#0f172a",
            fontFamily: "system-ui, sans-serif",
          }}
        >
          <section style={{ maxWidth: "480px", textAlign: "center" }} role="alert">
            <h1 style={{ fontSize: "28px", fontWeight: 700 }}>KAMPUSHUB needs to reload</h1>
            <p style={{ color: "#475569", lineHeight: 1.6 }}>
              Something went wrong while starting the app. No account or payment data was changed.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{
                marginTop: "16px",
                border: 0,
                borderRadius: "8px",
                padding: "10px 18px",
                background: "#0f2942",
                color: "white",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
