import sanitizeHtml from "sanitize-html";

const allowedStyles = {
  "*": {
    "font-family": [/^[\w\s,"'-]+$/],
    "font-size": [/^\d+(?:\.\d+)?(?:px|rem|em|pt)$/],
    color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i],
    "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i],
    "text-align": [/^(left|right|center|justify)$/],
    width: [/^\d+(?:\.\d+)?(?:px|%)$/],
    "min-width": [/^\d+(?:\.\d+)?(?:px|%)$/],
  },
};

/** Cleans editor HTML so only safe formatting, images, tables, links and YouTube embeds remain. */
export function sanitizeRichHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: [
      "h1",
      "h2",
      "h3",
      "h4",
      "p",
      "br",
      "hr",
      "span",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "mark",
      "sub",
      "sup",
      "blockquote",
      "ul",
      "ol",
      "li",
      "a",
      "img",
      "figure",
      "figcaption",
      "code",
      "pre",
      "div",
      "iframe",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "colgroup",
      "col",
    ],
    allowedAttributes: {
      "*": ["style", "class"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading", "decoding"],
      iframe: ["src", "width", "height", "allowfullscreen", "frameborder", "allow"],
      div: ["data-youtube-video"],
      th: ["colspan", "rowspan", "colwidth"],
      td: ["colspan", "rowspan", "colwidth"],
      col: ["span", "style"],
    },
    allowedStyles,
    allowedSchemes: ["https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com", "youtube.com"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer" }, true),
      img: sanitizeHtml.simpleTransform("img", { loading: "lazy", decoding: "async" }, true),
    },
    exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs["src"],
  });
}

/** Rich bodies are stored as HTML; older bodies are plain text. */
export function cleanBody(body: string) {
  return body.trimStart().startsWith("<") ? sanitizeRichHtml(body) : body;
}
