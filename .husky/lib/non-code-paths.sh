#!/usr/bin/env sh

# Which staged paths can't affect the check? Sourced by the pre-commit hook,
# which skips `pnpm check` when every staged path is on this list: a commit of
# docs or images alone has no script to parse.
#
# Everything not listed counts as code, so an unknown file type runs the check.
# That includes .html, .mjs, .json, .yml and .yaml. To let another kind of file
# skip it, add it here.
#
# Listed, by extension in any case:
#   text     .md .txt                              README, CHANGELOG, a licence
#   images   .png .jpg .jpeg .gif .svg .webp .ico  a screenshot, an exported loop
# by name:
#   LICENSE  in any folder
# and by folder:
#   .husky/  the hooks: git runs them, and `pnpm check` doesn't read them

NON_CODE_EXT_RE='\.(md|txt|png|jpe?g|gif|svg|webp|ico)$'

# all_non_code "<paths, one per line>"
#   Exits 0 when the list holds at least one path and every path is listed
#   above; exits 1 when it is empty or holds any code.
all_non_code() {
  _ncp_any=$(printf '%s\n' "$1" | grep -vE '^[[:space:]]*$' || true)
  [ -n "$_ncp_any" ] || return 1

  _ncp_code=$(printf '%s\n' "$_ncp_any" \
    | grep -viE "$NON_CODE_EXT_RE" \
    | grep -vE '(^|/)LICENSE$' \
    | grep -vE '^\.husky/' \
    || true)
  [ -z "$_ncp_code" ]
}
