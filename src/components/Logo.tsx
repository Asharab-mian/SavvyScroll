interface LogoProps {
  size?: number;
  className?: string;
}

export function Logo({ size = 48, className }: LogoProps) {
  return (
    <img
      src="/logo-car.png"
      alt="SavvyScroll"
      style={{ height: size, width: "auto" }}
      className={`block max-w-full bg-transparent object-contain select-none ${className ?? ""}`}
      loading="eager"
      decoding="async"
    />
  );
}

export default Logo;
