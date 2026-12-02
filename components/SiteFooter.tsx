export default function SiteFooter({ className }: { className: string }) {
  return (
    <footer className={`text-center text-sm ${className}`}>
      <p>
        电子系学生科协
        {' · '}
        <a href="https://github.com/final-deterrence/lveying" target="_blank" rel="noopener noreferrer" className="underline">
          项目 GitHub
        </a>
      </p>
      <p className="mt-1">
        © 2025 <a href="https://www.weitao-jiang.cn" target="_blank" rel="noopener noreferrer" className="underline">江玮陶</a>
      </p>
    </footer>
  );
}
