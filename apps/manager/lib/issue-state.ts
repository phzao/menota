import type { OperationListItem, OperationView } from './api-types';
import type {
  IssueFormErrors,
  IssueFormValues,
  IssueReview,
} from './issuance-form';

export type IssuePhase = 'edit' | 'review' | 'result';

export type SimilarCheck =
  { available: true; items: OperationListItem[] } | { available: false };

export interface IssueState {
  phase: IssuePhase;
  values: IssueFormValues | null;
  errors: IssueFormErrors;
  error: string | null;
  operation: OperationView | null;
  review: IssueReview | null;
  similar: SimilarCheck | null;
  conflictOperationId: string | null;
}

export const INITIAL_ISSUE_STATE: IssueState = {
  phase: 'edit',
  values: null,
  errors: {},
  error: null,
  operation: null,
  review: null,
  similar: null,
  conflictOperationId: null,
};
