import { useEffect, useRef, useState } from 'react';
import { AppUser, ChatMessage, LearningPlan, Lesson } from '../types';
import { Chat, Part, createChat } from '../services/aiService';
import { messageOf } from '../lib/attempt';

// The AI tutor. A new conversation starts when the user or the open plan changes.
export const useTutor = (user: AppUser | null, plan: LearningPlan | null, lesson: Lesson | null) => {
  const place = useRef({});
  place.current = { planId: plan?.id, lessonId: lesson?.id };
  const [isOpen, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setSending] = useState(false);
  const chat = useRef<Chat | null>(null);
  const conversation = useRef(0);

  // Starts a new conversation: answers still arriving for the old one are ignored.
  const startOver = () => {
    conversation.current += 1;
    chat.current = user ? createChat(() => place.current) : null;
    setMessages([]);
    setSending(false);
  };

  useEffect(() => {
    startOver();
    setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, plan?.id]);

  const send = async (text: string, image?: string) => {
    if (!chat.current || isSending) return;
    const mine = conversation.current;
    const isCurrent = () => conversation.current === mine;
    setSending(true);
    setMessages(prev => [...prev, { role: 'user', content: text, ...(image ? { image } : {}) }]);
    try {
      const parts: Part[] = [{ text }];
      if (image) parts.push({ inlineData: { mimeType: image.match(/data:(.*);base64,/)?.[1] || 'image/jpeg', data: image.split(',')[1] } });
      const stream = await chat.current.sendMessageStream({ message: parts });
      if (!isCurrent()) return;
      let content = '';
      setMessages(prev => [...prev, { role: 'model', content }]);
      for await (const chunk of stream) {
        if (!isCurrent()) return;
        content += chunk.text;
        const soFar = content;
        setMessages(prev => [...prev.slice(0, -1), { role: 'model', content: soFar }]);
      }
    } catch (error) {
      console.error('Tutor failed', error);
      if (!isCurrent()) return;
      const reply: ChatMessage = { role: 'model', content: messageOf(error, 'Sorry, something went wrong. Please try again.') };
      // Replace an empty placeholder instead of leaving it loading forever.
      setMessages(prev => { const last = prev[prev.length - 1]; return last?.role === 'model' && !last.content ? [...prev.slice(0, -1), reply] : [...prev, reply]; });
    } finally {
      if (isCurrent()) setSending(false);
    }
  };

  return { subject: lesson?.title || null, isOpen, setOpen, messages, isSending, send, reset: startOver };
};
export type Tutor = ReturnType<typeof useTutor>;
