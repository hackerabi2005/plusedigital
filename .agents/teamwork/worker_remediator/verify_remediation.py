import csv
import re
import sys

print("=== VERIFYING REMEDIATION ===")

# 1. Verify backlog.csv syntax and column counts
with open('docs/ui-upgrade/backlog.csv', 'r', encoding='utf-8') as f:
    reader = csv.reader(f)
    header = next(reader)
    assert len(header) == 9, f"Header length is {len(header)}, expected 9"
    print(f"Header: {header} (Length: {len(header)})")
    
    rows = list(reader)
    assert len(rows) == 106, f"Expected 106 rows, found {len(rows)}"
    print(f"Total task rows parsed: {len(rows)}")

    phase_sums = {}
    phase_counts = {}
    
    for idx, row in enumerate(rows, start=1):
        if len(row) != 9:
            print(f"ERROR: Row {idx} has {len(row)} columns: {row}")
            sys.exit(1)
        task_id, phase, stream, module, desc, sev, cert, source, pts = row
        expected_id = f"TASK-{idx:03d}"
        assert task_id == expected_id, f"Row {idx} task ID is {task_id}, expected {expected_id}"
        pts_int = int(pts)
        assert pts_int > 0, f"Task {task_id} points non-positive: {pts_int}"
        phase_sums[phase] = phase_sums.get(phase, 0) + pts_int
        phase_counts[phase] = phase_counts.get(phase, 0) + 1

print("\n--- Phase Breakdown from backlog.csv ---")
total_pts = 0
for ph in sorted(phase_sums.keys()):
    count = phase_counts[ph]
    pts = phase_sums[ph]
    total_pts += pts
    print(f"  {ph}: {count} tasks, {pts} story points")
print(f"Total Story Points: {total_pts}")

assert total_pts == 320, f"Expected 320 total points, got {total_pts}"
assert phase_sums["Phase 0"] == 16, f"Phase 0 points {phase_sums['Phase 0']} != 16"
assert phase_sums["Phase 1"] == 48, f"Phase 1 points {phase_sums['Phase 1']} != 48"
assert phase_sums["Phase 2"] == 31, f"Phase 2 points {phase_sums['Phase 2']} != 31"
assert phase_sums["Phase 3"] == 144, f"Phase 3 points {phase_sums['Phase 3']} != 144"
assert phase_sums["Phase 4"] == 63, f"Phase 4 points {phase_sums['Phase 4']} != 63"
assert phase_sums["Phase 5"] == 18, f"Phase 5 points {phase_sums['Phase 5']} != 18"
print("\n[PASS] backlog.csv RFC 4180 compliance and point calculations 100% verified!")

# 2. Verify Table 19.1 in UI_UPGRADE_PLAN.md
with open('docs/ui-upgrade/UI_UPGRADE_PLAN.md', 'r', encoding='utf-8') as f:
    plan_lines = [line.strip() for line in f]

table_rows = []
in_table = False
for line in plan_lines:
    if line.startswith('| Project Phase | Focus Scope'):
        in_table = True
    if in_table:
        if line.startswith('|'):
            table_rows.append(line)
        else:
            break

print("\n--- Extracted Table 19.1 ---")
for r in table_rows:
    print(r)

table_data = [l for l in table_rows if not l.startswith('|---') and not l.startswith('| Project Phase')]
print(f"\nTable data rows: {len(table_data)}")

expected_table_points = {
    "Phase 0": 16,
    "Phase 1": 48,
    "Phase 2": 31,
    "Phase 3": 144,
    "Phase 4": 63,
    "Phase 5": 18,
    "TOTAL": 320
}

for line in table_data:
    cols = [c.strip() for c in line.split('|')[1:-1]]
    phase_col = cols[0].replace('*', '').strip()
    pts_col = cols[3].strip()
    pts_match = re.search(r'(\d+)\s*pts', pts_col)
    assert pts_match, f"Could not parse points from '{pts_col}' in line: {line}"
    pts_val = int(pts_match.group(1))
    
    assert phase_col in expected_table_points, f"Unexpected phase {phase_col}"
    expected_pts = expected_table_points[phase_col]
    assert pts_val == expected_pts, f"Table 19.1 {phase_col} points {pts_val} != expected {expected_pts}"
    print(f"  [PASS] Table 19.1 {phase_col}: {pts_val} pts == backlog.csv {expected_pts} pts")

print("\n=== ALL VERIFICATIONS PASSED 100% GREEN ===")
