// انتقال ناعم عند كل تنقّل بين الصفحات
export default function Template({ children }) {
  return <div className="page-enter">{children}</div>;
}
