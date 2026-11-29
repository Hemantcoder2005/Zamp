import "./globals.css";
export const metadata = {
  title: "Zamp — Invoice intelligence",
  description:
    "A private invoice workspace with source-linked evidence review.",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
