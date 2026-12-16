const svg = (path: string) => (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);
export const mailIcons = {
  /** Mark as read: a tick in a circle. */
  markRead: svg("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M8 12.5l2.8 2.8L16 9.5"),
  /** Mark as unread: the unread dot. */
  markUnread: (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="5.5"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  ),
  envelope: svg("M3 6h18v12H3z M3 7l9 6 9-6"),
  envelopeOpen: svg("M3 10l9-6 9 6v9H3z M3 10l9 6 9-6"),
  flag: svg("M5 21V4 M5 4h11l-2 4 2 4H5"),
  /** Inquiry: a price tag. */
  inquiry: svg("M3 12V4h8l10 10-8 8L3 12z M7.5 7.5a1 1 0 1 0 0.01 0"),
  trash: svg("M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6"),
};
