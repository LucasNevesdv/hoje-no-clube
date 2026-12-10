import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";

export async function readLine(promptText: string): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(promptText);
  } finally {
    prompt.close();
  }
}

export async function readHidden(promptText: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Execute o comando em um terminal interativo para ocultar a senha.");
  }

  emitKeypressEvents(input);
  return new Promise((resolve, reject) => {
    const characters: string[] = [];
    const onKeypress = (text: string | undefined, key: { name?: string; ctrl?: boolean; meta?: boolean }) => {
      if (key.ctrl && key.name === "c") {
        finish(new Error("Operação cancelada."));
        return;
      }
      if (key.name === "return" || key.name === "enter") {
        finish();
        return;
      }
      if (key.name === "backspace") {
        characters.pop();
        return;
      }
      if (text && !key.ctrl && !key.meta && text !== "\u0000") {
        characters.push(text);
      }
    };

    const finish = (error?: Error) => {
      input.off("keypress", onKeypress);
      input.setRawMode(false);
      process.stdout.write("\n");
      if (error) {
        reject(error);
      } else {
        resolve(characters.join(""));
      }
    };

    process.stdout.write(promptText);
    input.setRawMode(true);
    input.resume();
    input.on("keypress", onKeypress);
  });
}
