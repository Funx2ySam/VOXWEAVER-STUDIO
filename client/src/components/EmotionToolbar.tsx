const EMOTIONS = ["[happy]", "[sad]", "[angry]", "[excited]", "[calm]", "[nervous]", "[confident]", "[surprised]", "[empathetic]", "[sarcastic]", "[serious]", "[curious]"];
const TONES = ["[soft tone]", "[whispering]", "[shouting]", "[in a hurry tone]", "[warm tone]", "[cold tone]", "[dramatic tone]"];
const ACTIONS = ["[laughing]", "[chuckling]", "[sigh]", "[gasp]", "[inhale]", "[exhale]", "[pause]", "[long pause]", "[audience laughing]", "[background laughter]"];

type Props = {
  onInsert: (tag: string) => void;
};

export function EmotionToolbar({ onInsert }: Props) {
  return (
    <div>
      <div className="toolbar">
        {EMOTIONS.map((tag) => (
          <button key={tag} type="button" className="tag-btn" onClick={() => onInsert(tag)}>
            {tag}
          </button>
        ))}
      </div>
      <div className="toolbar">
        {TONES.map((tag) => (
          <button key={tag} type="button" className="tag-btn" onClick={() => onInsert(tag)}>
            {tag}
          </button>
        ))}
      </div>
      <div className="toolbar">
        {ACTIONS.map((tag) => (
          <button key={tag} type="button" className="tag-btn" onClick={() => onInsert(tag)}>
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}