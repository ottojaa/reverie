/** Where a document's page lives, as the router's `/document/$id` route builds it: for the `href` of a plain link. */
export function documentHref(id: string): string {
    return '/document/' + encodeURIComponent(id);
}
