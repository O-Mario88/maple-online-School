/** What the typed page takes, in the browser and inside the phone apps alike. */
export interface SolutionPageProps {
  /** The work in the marks of solution-text.ts. Read when the page opens; from then on the page holds it. */
  readonly solution: string;
  readonly finalAnswer: string;
  /** Where the assignment's own picture is, or '' when it has none. */
  readonly picture: string;
  /** What the picture shows, for the button that puts it in. */
  readonly pictureName: string;
  readonly editable: boolean;
  /** Filling the screen: the page scrolls inside it, under its toolbar. */
  readonly full: boolean;
  /** As full screen, but inside a box of its own on the page: the phone apps' typed page. */
  readonly fills?: boolean;
  readonly onChange: (solution: string, finalAnswer: string) => void;
  readonly onFull: () => void;
  /** Where the line with the caret is, from the top of the page: for a web view as tall as the work, whose page can't see it. */
  readonly onCaret?: (top: number, bottom: number) => void;
}
