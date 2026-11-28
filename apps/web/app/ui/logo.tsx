/** Суралц брэндийн тэмдэг (хуудас + оч). Өнгө нь `currentColor` — эцэг элементийн `color`-оос авна. */
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="48 48 928 928"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M434 940C349 808 187 644 82 524C17 450 167 386 257 395C303 552 393 742 434 940Z" />
      <path fillRule="evenodd" d="M434 940C443 747 353 543 298 371C282 322 311 288 353 262C496 174 714 102 882 85C924 79 959 109 957 151L923 652C921 684 900 706 870 707C690 710 538 803 434 940ZM648 250C642 363 580 429 460 440C580 451 640 513 648 630C655 513 717 451 835 440C718 430 655 365 648 250Z" />
    </svg>
  );
}
