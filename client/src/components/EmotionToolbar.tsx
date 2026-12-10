import { getFishModelSpec } from "@voxweaver/shared";
import { useI18n } from "../i18n";

const EMOTIONS = ["[happy]", "[sad]", "[angry]", "[excited]", "[calm]", "[nervous]", "[confident]", "[surprised]", "[empathetic]", "[sarcastic]", "[serious]", "[curious]"];
const TONES = ["[soft tone]", "[whispering]", "[shouting]", "[in a hurry tone]", "[warm tone]", "[cold tone]", "[dramatic tone]"];
const ACTIONS = ["[laughing]", "[chuckling]", "[sigh]", "[gasp]", "[inhale]", "[exhale]", "[pause]", "[long pause]", "[audience laughing]", "[background laughter]"];
const S3_SCOPED_AND_DIRECTOR = [
  "<whisper>...</whisper>",
  "<emphasis>...</emphasis>",
  "[breathless, speaking fast]",
  "[barely holding back tears]",
  "[warm, gentle smile]",
];

type Props = {
  onInsert: (tag: string) => void;
  fishModel?: string;
};

export function EmotionToolbar({ onInsert, fishModel }: Props) {
  const { t } = useI18n();
  const supportsScopedTags = getFishModelSpec(fishModel)?.supportsScopedTags ?? false;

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
      {supportsScopedTags && (
        <>
          <p className="status muted small">{t("fish.scopedTagsHint")}</p>
          <div className="toolbar">
            {S3_SCOPED_AND_DIRECTOR.map((tag) => (
              <button key={tag} type="button" className="tag-btn" onClick={() => onInsert(tag)}>
                {tag}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}