import { useTranslation } from 'react-i18next';
import { ArrowUpOutlined } from '@ant-design/icons';

export function PromptIdeas({ ideas, onSelect }: { ideas: string[]; onSelect(value: string): void }) {
  const { t } = useTranslation();
  return (
    <div className="prompt-ideas">
      <span className="eyebrow">{t('ui.refine.tips')}</span>
      <div>
        {ideas.map((idea) => (
          <button type="button" key={idea} onClick={() => onSelect(idea)}>
            <span>{idea}</span>
            <ArrowUpOutlined />
          </button>
        ))}
      </div>
    </div>
  );
}
