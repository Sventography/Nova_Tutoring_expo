import { getCardsById } from "../_lib/flashcards";
import { buildQuiz } from "../_lib/quiz";

export type QuizOption = { text: string; correct: boolean };
export type QuizItem = { prompt: string; options: QuizOption[] };

export function buildQuizFromCards(topic: string, count = 20): QuizItem[] {
  return buildQuiz(getCardsById(topic), count).map(({ question, answer, choices }) => ({
    prompt: question,
    options: choices.map(text => ({ text, correct: text === answer })),
  }));
}
