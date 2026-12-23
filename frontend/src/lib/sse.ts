// Incremental Server-Sent Events (SSE) frame parser for ReadableStream consumers.

export interface RawSseFrame {
  event: string;
  data: string;
}

export const createSseParser = (onFrame: (frame: RawSseFrame) => void) => {
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let event = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (!line || line.startsWith(':')) continue; // ignore blank lines & SSE comments/heartbeats
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value || 'message';
      else if (field === 'data') dataLines.push(value);
    }

    if (dataLines.length > 0) {
      onFrame({ event, data: dataLines.join('\n') });
    }
  };

  const push = (chunk: string) => {
    if (!chunk) return;
    buffer += chunk.replace(/\r\n/g, '\n');
    let sep = buffer.indexOf('\n\n');
    while (sep !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      if (block.trim()) dispatchBlock(block);
      sep = buffer.indexOf('\n\n');
    }
  };

  const flush = () => {
    const tail = buffer.trim();
    buffer = '';
    if (tail) dispatchBlock(tail);
  };

  return { push, flush };
};
