export function FinderSvg({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id="finderGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#56C1FF" />
          <stop offset="100%" stopColor="#1261E8" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#finderGrad)" />
      <path d="M32 4H46C53.732 4 60 10.268 60 18V46C60 53.732 53.732 60 46 60H32C28 45 27 25 32 4Z" fill="#E3F2FF" fillOpacity="0.9" />
      <path d="M32 4C27 25 28 40 31.5 40.5C34 40.8 34.5 48 32 60" stroke="#184794" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="19" y="21" width="3.8" height="7.5" rx="1.9" fill="#184794" />
      <rect x="41" y="21" width="3.8" height="7.5" rx="1.9" fill="#184794" />
      <path d="M18 39.5C22.5 45.5 41.5 45.5 46 39.5" stroke="#184794" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LaunchpadSvg({ size = 48 }: { size?: number }) {
  const colors = [
    "#FF5F57", "#FF9F0A", "#FFD60A",
    "#30D158", "#32ADE6", "#0A84FF",
    "#BF5AF2", "#FF375F", "#AC8E68",
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <rect x="4" y="4" width="56" height="56" rx="14" fill="#2A2B36" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
      {colors.map((c, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        return (
          <rect
            key={idx}
            x={14 + col * 13}
            y={14 + row * 13}
            width="9.5"
            height="9.5"
            rx="2.6"
            fill={c}
          />
        );
      })}
    </svg>
  );
}

export function SettingsSvg({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id="setBg" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9EA4B0" />
          <stop offset="100%" stopColor="#5C626E" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="14" fill="url(#setBg)" />
      <circle cx="32" cy="32" r="17" stroke="#2D3139" strokeWidth="4" strokeDasharray="5 3.5" />
      <circle cx="32" cy="32" r="11" fill="#D8DCE3" stroke="#2D3139" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="4.5" fill="#464B55" />
    </svg>
  );
}

export function TrashSvg({ size = 48, full = false }: { size?: number; full?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <path d="M16 18H48L44 54C43.7 56.3 41.8 58 39.5 58H24.5C22.2 58 20.3 56.3 20 54L16 18Z" fill="rgba(220,228,238,0.82)" stroke="rgba(120,130,145,0.65)" strokeWidth="2" />
      <ellipse cx="32" cy="18" rx="16.5" ry="4" fill="#D5DCE6" stroke="rgba(100,110,125,0.6)" strokeWidth="1.5" />
      {full && (
        <>
          <path d="M22 16L27 10L34 15L29 19Z" fill="#FFF" stroke="#9AA5B5" strokeWidth="1.2" />
          <path d="M33 17L39 11L44 16L37 20Z" fill="#F2F6FC" stroke="#9AA5B5" strokeWidth="1.2" />
        </>
      )}
      <line x1="25" y1="26" x2="26.5" y2="50" stroke="rgba(110,120,135,0.55)" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="32" y1="26" x2="32" y2="50" stroke="rgba(110,120,135,0.55)" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="39" y1="26" x2="37.5" y2="50" stroke="rgba(110,120,135,0.55)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function MacFolderSvg({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <path
        d="M6 16C6 12.6863 8.68629 10 12 10H23.5C25.4 10 27.1 10.9 28.2 12.4L30.4 15.2C31.1 16.2 32.3 16.8 33.5 16.8H52C55.3137 16.8 58 19.4863 58 22.8V48C58 51.3137 55.3137 54 52 54H12C8.68629 54 6 51.3137 6 48V16Z"
        fill="#399AF7"
      />
      <rect x="6" y="20" width="52" height="34" rx="6" fill="#64B9FF" />
      <rect x="6" y="20" width="52" height="2.5" fill="rgba(255,255,255,0.28)" />
    </svg>
  );
}

export function MacFileSvg({ ext, size = 44 }: { ext: string; size?: number }) {
  const e = ext.toLowerCase();
  let badgeColor = "#8E8E93";
  let label = e.slice(0, 4).toUpperCase() || "FILE";
  if (["pdf"].includes(e)) badgeColor = "#FF453A";
  else if (["rs", "ts", "tsx", "js", "py", "json", "html", "css"].includes(e)) badgeColor = "#0A84FF";
  else if (["zip", "rar", "7z", "tar", "gz"].includes(e)) badgeColor = "#FF9F0A";
  else if (["mp3", "wav", "flac", "ogg"].includes(e)) badgeColor = "#FF375F";
  else if (["mp4", "mkv", "mov", "webm"].includes(e)) badgeColor = "#BF5AF2";
  else if (["doc", "docx", "txt", "md"].includes(e)) badgeColor = "#30D158";
  else if (["exe", "msi"].includes(e)) badgeColor = "#5E5CE6";

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <path
        d="M14 6H40L52 18V54C52 56.2091 50.2091 58 48 58H14C11.7909 58 10 56.2091 10 54V10C10 7.79086 11.7909 6 14 6Z"
        fill="#F4F5F8"
        stroke="rgba(0,0,0,0.14)"
        strokeWidth="1.5"
      />
      <path d="M40 6L52 18H43C41.3431 18 40 16.6569 40 15V6Z" fill="#D4D8E0" />
      <rect x="14" y="34" width="34" height="14" rx="4" fill={badgeColor} />
      <text
        x="31"
        y="44"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="8.5"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}
