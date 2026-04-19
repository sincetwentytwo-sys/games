# RO107 Parsing/Encoding Note

## Root Cause
- The RO107 parser itself can work correctly (confirmed by file-based Node scripts and Python client).
- Most "parsing broken" cases during this session were caused by **PowerShell inline piping** (`@' ... '@ | node -`) with non-ASCII SQL/output.
- In that path, Korean literals in SQL (e.g. `공장.MD픽`) can be mangled before Node executes, leading to false `0` matches and garbled output.

## Fixed Approach
- Use file-based execution and UTF-8 safe SQL transport.
- Use [`midas_query_tool.js`](./midas_query_tool.js):
  - `--sql-file` for UTF-8 SQL file input
  - `--sql-b64` for safest PowerShell transport
  - optional `--out` for UTF-8 JSON output

## Recommended Usage
```powershell
$sql = "SELECT CONCAT(StyleID,'') as sid, CONCAT(StyleName,'') as sn FROM StyleMt WHERE StyleName='공장.MD픽'"
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($sql))
node .\midas_query_tool.js --account m7itsit --sql-b64 $b64 --out .\result.json
```

## Safety Rule
- Avoid ad-hoc Korean SQL through `node -` stdin in PowerShell.
- Prefer `midas_query_tool.js` for all Korean style/item filtering queries.
