import "./globals.css";
export const metadata = {
  title: "Invoice workspace",
  description: "Private invoice library and evidence review",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
