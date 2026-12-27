// An error whose message is written for the person using the site.
export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const notFound = (what = 'page') => new UserError(`We can't find that ${what}. The link may be wrong, or it may have been removed.`, 404);
export const notAllowed = (message = 'Only the organiser can do that.') => new UserError(message, 403);
