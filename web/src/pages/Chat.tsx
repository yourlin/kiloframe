import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PageHead } from '../components/PageHead';
import { ChatPanel } from '../components/chat/ChatPanel';
import { AgentDock } from '../components/chat/AgentDock';

/** Chat creation: non-experts generate images / video / music and build workflows by talking to the AI producer */
export default function Chat() {
  const { t } = useTranslation();
  const { chatId } = useParams();
  const nav = useNavigate();
  return (
    <div className="chat-page">
      <PageHead section={t('ui.refine.process')} title={t('ui.chat.title')} sub={t('ui.refine.chatSub')} />
      <div className="chat-surface rise rise-1">
        <ChatPanel
          chatId={chatId ?? null}
          onChatChange={(id) => {
            if (id !== chatId) nav(`/chat/${id}`, { replace: !chatId });
          }}
        />
      </div>
      <AgentDock />
    </div>
  );
}
