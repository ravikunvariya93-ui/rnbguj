/**
 * Password required to delete a bill.
 *
 * Used by the "Delete Bill" action on the Bills list (/bills) and by the
 * DELETE /api/bills/[id] route, which rejects any request that does not send
 * this value as `deletePassword` in the JSON body.
 *
 * Change this value to change the delete password.
 */
export const BILL_DELETE_PASSWORD = 'delete@123';
