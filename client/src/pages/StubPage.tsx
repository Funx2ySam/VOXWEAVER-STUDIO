type Props = { title: string; description: string };

export function StubPage({ title, description }: Props) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <p>{description}</p>
      <p className="status">Reserved per spec — not required for MVP acceptance.</p>
    </div>
  );
}