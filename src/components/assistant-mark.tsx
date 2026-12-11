export function AssistantMark({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12 1.2 14.1 8.6 21.6 12 14.1 15.4 12 22.8 9.9 15.4 2.4 12 9.9 8.6 12 1.2Z" />
      <path d="M18.6 1.6 19.4 4.2 22 5.1 19.4 6 18.6 8.6 17.8 6 15.2 5.1 17.8 4.2 18.6 1.6Z" />
    </svg>
  );
}
