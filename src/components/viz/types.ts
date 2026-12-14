/** Formats a number for display. Charts never hard-code number formats; callers pass these. */
export type Formatter = (value: number) => string;

/** Heading levels a chart frame may render. Pages own h1; panels are h2, nested charts h3 or h4. */
export type HeadingLevel = 2 | 3 | 4;

/** Visual role of a mark. Colour marks the subject in focus; gray carries context. */
export type MarkVariant = "normal" | "focus" | "context";
