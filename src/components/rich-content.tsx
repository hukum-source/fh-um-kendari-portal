/** Shows a news or page body: sanitized HTML from the editor, or older plain-text paragraphs. */
export function RichContent({ body, empty }: { body: string; empty: React.ReactNode }) {
  if (!body.trim()) return <>{empty}</>;
  if (body.trimStart().startsWith("<")) {
    return <div className="rich-content" dangerouslySetInnerHTML={{ __html: body }} />;
  }
  return (
    <>
      {body.split(/\n{2,}/).map((paragraph, index) => (
        <p key={`${index}-${paragraph.slice(0, 20)}`} className="mb-5 whitespace-pre-wrap">
          {paragraph}
        </p>
      ))}
    </>
  );
}
