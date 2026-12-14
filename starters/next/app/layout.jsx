import "@cudoment/cudoc/styles.css"

export const metadata = { title: "cudoc starter" }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body
        style={{ maxWidth: "44rem", margin: "2rem auto", padding: "0 1rem" }}
      >
        {children}
      </body>
    </html>
  )
}
