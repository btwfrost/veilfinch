interface LogoMarkProps {
  size?: number;
  className?: string;
}

export function LogoMark({ size = 32, className = '' }: LogoMarkProps) {
  return (
    <img
      src="/brand/veilfinch-mark.svg"
      width={size}
      height={size}
      alt=""
      className={`logo-mark ${className}`.trim()}
      draggable={false}
    />
  );
}

interface LogoProps {
  tone?: 'ink' | 'cream';
  size?: number;
  className?: string;
}

export function Logo({ tone = 'ink', size = 32, className = '' }: LogoProps) {
  return (
    <span className={`logo logo--${tone} ${className}`.trim()}>
      <LogoMark size={size} />
      <span className="logo-word">veilfinch</span>
    </span>
  );
}
