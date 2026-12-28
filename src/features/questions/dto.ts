export interface AnswerDTO {
  id: string;
  body: string;
  createdAt: string;
}

export interface QuestionDTO {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
  answers: AnswerDTO[];
}
