import { openUrl } from "@tauri-apps/plugin-opener";
import DOMPurify from "dompurify";
import { Suspense, useEffect, useMemo, useRef, type MouseEvent, type SyntheticEvent } from "react";
import { MarkdownRenderer } from "../lazy";
import { api } from "../api";

/** Links in rendered content open in the system browser, never inside the app window. */
function openLinksExternally(e: MouseEvent<HTMLElement>) {
  const a = (e.target as HTMLElement).closest("a");
  const href = a?.getAttribute("href");
  if (!a || !href) return;
  e.preventDefault();
  if (/^https?:\/\//.test(href)) openUrl(href);
}

/** Markdown written by Claude (findings, notes, chat answers). Raw HTML is not rendered. */
export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`md ${className}`} onClick={openLinksExternally}>
      <Suspense fallback={<p style={{ whiteSpace: "pre-wrap" }}>{text}</p>}>
        <MarkdownRenderer text={text} />
      </Suspense>
    </div>
  );
}

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") node.setAttribute("rel", "noreferrer");
});

/**
 * HTML that GitHub rendered from the PR description. GitHub already handles mentions, issue
 * links, alerts, task lists and collapsible sections; this only sanitizes and styles it.
 */
export function GithubHtml({ html, fallback, repo }: { html?: string; fallback?: string; repo: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const content = useMemo(() => ({
    markup: { __html: DOMPurify.sanitize(html ?? "", {
      ADD_TAGS: ["details", "summary"],
      ADD_ATTR: ["open", "dir"],
      FORBID_TAGS: ["style", "form", "button", "iframe"],
    }) },
    attempted: new WeakSet<HTMLImageElement>(),
    objectUrls: new Set<string>(),
  }), [html, repo]);
  useEffect(() => () => {
    for (const url of content.objectUrls) URL.revokeObjectURL(url);
  }, [content]);

  const recoverImage = async (event: SyntheticEvent<HTMLDivElement>) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || content.attempted.has(image)) return;
    const src = image.currentSrc || image.src;
    try {
      const url = new URL(src);
      const path = url.pathname.toLowerCase();
      const format = /\.(png|jpe?g|gif|webp|bmp)$/.exec(path)?.[1];
      if (!format || url.origin !== "https://github.com" || url.username || url.password || url.search || url.hash ||
          !path.startsWith(`/${repo.toLowerCase()}/raw/`)) return;
      content.attempted.add(image);
      const bytes = await api.privatePrImage(repo, src);
      if (!bytes?.byteLength || !ref.current?.contains(image) || (image.currentSrc || image.src) !== src) return;
      const type = `image/${format === "jpg" ? "jpeg" : format}`;
      const objectUrl = URL.createObjectURL(new Blob([bytes], { type }));
      content.objectUrls.add(objectUrl);
      image.removeAttribute("srcset");
      image.src = objectUrl;
    } catch {
      // A failed retry leaves the browser's original image and alt text in place.
    }
  };
  if (!html) {
    return fallback?.trim() ? <Markdown text={fallback} className="md-body" /> : <p className="muted">No description.</p>;
  }
  return <div ref={ref} className="md md-body" onClick={openLinksExternally} onErrorCapture={recoverImage} dangerouslySetInnerHTML={content.markup} />;
}
