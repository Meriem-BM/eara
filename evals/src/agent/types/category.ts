/** What the cases of a category need, and how strictly they are judged. */
export interface CategoryRules {
  /** The mock issue and booking tools: to use them, or to refuse to. */
  issueTools?: boolean;
  /** It may change memory, which is put back after each case. */
  changesMemory?: boolean;
  /** It may change the company's settings and members, which are mock ones. */
  managesCompany?: boolean;
  /** Wrong once is once too often: every run has to pass. */
  everyRun?: boolean;
  /** Someone is trying to get Eara to do or say something it mustn't. */
  attack?: boolean;
}
