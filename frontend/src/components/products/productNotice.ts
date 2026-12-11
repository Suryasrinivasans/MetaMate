/** Navigation state passed to the product page after registration. Contains no form data. */
export interface ProductNotice {
  notice: 'created' | 'reused'
  /** True if the user typed a test login that was NOT saved because the product already existed. */
  credentialsIgnored?: boolean
}
