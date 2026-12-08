#![cfg_attr(not(test), no_std)]

use core::cmp::{max, min};
use core::slice;

#[cfg(not(test))]
#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// Scratch arena (512 KiB) aligned to 4 bytes for zero-dependency JS <-> WASM interop.
pub const SCRATCH_CAPACITY: usize = 524_288;
const SCRATCH_WORDS: usize = SCRATCH_CAPACITY / 4;

#[repr(align(8))]
struct ScratchArena {
    words: [u32; SCRATCH_WORDS],
}

static mut SCRATCH: ScratchArena = ScratchArena {
    words: [0; SCRATCH_WORDS],
};

#[no_mangle]
pub extern "C" fn scratch_ptr() -> *mut u8 {
    unsafe { core::ptr::addr_of_mut!(SCRATCH.words).cast::<u8>() }
}

#[no_mangle]
pub extern "C" fn scratch_len() -> usize {
    SCRATCH_CAPACITY
}

/// Computes non-negative net amount after discount (`gross - discount`, clamped >= 0).
#[no_mangle]
pub extern "C" fn net_amount(gross_cents: i32, discount_cents: i32) -> i32 {
    if gross_cents <= 0 {
        return 0;
    }
    if discount_cents <= 0 {
        return gross_cents;
    }
    gross_cents.saturating_sub(discount_cents).max(0)
}

/// Sums non-negative pending balances across `len` interleaved `[amount, paid]` i32 pairs.
#[no_mangle]
pub extern "C" fn sum_pending(ptr: *const i32, len: usize) -> i32 {
    if ptr.is_null() || len == 0 {
        return 0;
    }
    let count = len.min(SCRATCH_CAPACITY / 8);
    let pairs = unsafe { slice::from_raw_parts(ptr, count * 2) };
    let mut total: i32 = 0;
    let mut i = 0;
    while i < count {
        let amount = pairs[i * 2];
        let paid = pairs[i * 2 + 1];
        if amount > 0 {
            let due = if paid > 0 {
                amount.saturating_sub(paid).max(0)
            } else {
                amount
            };
            total = total.saturating_add(due);
        }
        i += 1;
    }
    total
}

/// Aggregates gross, effective discount, and net payable in one pass.
#[no_mangle]
pub extern "C" fn batch_invoice_totals(
    costs_ptr: *const i32,
    discounts_ptr: *const i32,
    count: usize,
    out_gross_ptr: *mut i32,
    out_discount_ptr: *mut i32,
    out_net_ptr: *mut i32,
) {
    let mut gross_total: i32 = 0;
    let mut discount_total: i32 = 0;
    let mut net_total: i32 = 0;

    if !costs_ptr.is_null() && count > 0 {
        let costs = unsafe { slice::from_raw_parts(costs_ptr, count) };
        let discounts = if discounts_ptr.is_null() {
            &[][..]
        } else {
            unsafe { slice::from_raw_parts(discounts_ptr, count) }
        };

        let mut i = 0;
        while i < count {
            let c = max(0, costs[i]);
            let d_raw = if i < discounts.len() {
                max(0, discounts[i])
            } else {
                0
            };
            let d = min(c, d_raw);
            let n = c.saturating_sub(d);
            gross_total = gross_total.saturating_add(c);
            discount_total = discount_total.saturating_add(d);
            net_total = net_total.saturating_add(n);
            i += 1;
        }
    }

    unsafe {
        if !out_gross_ptr.is_null() {
            *out_gross_ptr = gross_total;
        }
        if !out_discount_ptr.is_null() {
            *out_discount_ptr = discount_total;
        }
        if !out_net_ptr.is_null() {
            *out_net_ptr = net_total;
        }
    }
}

#[inline]
fn to_lower_ascii(b: u8) -> u8 {
    if b.is_ascii_uppercase() {
        b + 32
    } else {
        b
    }
}

#[inline]
fn is_ws(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\n' | b'\r')
}

#[inline]
fn is_sep(b: u8) -> bool {
    is_ws(b) || matches!(b, b'-' | b'_' | b'/' | b',' | b'.' | b':' | b';' | b'#' | b'|' | b'(' | b')')
}

fn trim_ascii(bytes: &[u8]) -> &[u8] {
    let mut start = 0;
    let mut end = bytes.len();
    while start < end && is_ws(bytes[start]) {
        start += 1;
    }
    while end > start && is_ws(bytes[end - 1]) {
        end -= 1;
    }
    &bytes[start..end]
}

fn is_identifier_like(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return false;
    }
    let mut digits = 0usize;
    for &b in bytes {
        if b.is_ascii_digit() {
            digits += 1;
        } else if !matches!(b, b'#' | b'+' | b'-' | b' ') {
            return false;
        }
    }
    digits >= 3
}

fn eq_ignore_ascii(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut i = 0;
    while i < a.len() {
        if to_lower_ascii(a[i]) != to_lower_ascii(b[i]) {
            return false;
        }
        i += 1;
    }
    true
}

fn starts_with_ignore_ascii(hay: &[u8], needle: &[u8]) -> bool {
    if needle.len() > hay.len() {
        return false;
    }
    eq_ignore_ascii(&hay[..needle.len()], needle)
}

fn find_ignore_ascii(hay: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() {
        return Some(0);
    }
    if needle.len() > hay.len() {
        return None;
    }
    let limit = hay.len() - needle.len();
    let first = to_lower_ascii(needle[0]);
    let mut i = 0;
    while i <= limit {
        if to_lower_ascii(hay[i]) == first && eq_ignore_ascii(&hay[i..i + needle.len()], needle) {
            return Some(i);
        }
        i += 1;
    }
    None
}

fn subsequence_score(hay: &[u8], needle: &[u8]) -> i32 {
    if needle.len() < 2 || needle.len() > hay.len() {
        return 0;
    }
    let mut qi = 0usize;
    let mut first_pos = 0usize;
    let mut last_pos = 0usize;
    let mut hi = 0usize;
    while hi < hay.len() && qi < needle.len() {
        if to_lower_ascii(hay[hi]) == to_lower_ascii(needle[qi]) {
            if qi == 0 {
                first_pos = hi;
            }
            last_pos = hi;
            qi += 1;
        }
        hi += 1;
    }
    if qi < needle.len() {
        return 0;
    }
    let span = last_pos - first_pos + 1;
    if span > needle.len().saturating_mul(4) {
        return 0;
    }
    let compactness = ((needle.len() * 25) / span) as i32;
    (20 + compactness).min(45)
}

fn score_single_token(q: &[u8], text: &[u8]) -> i32 {
    if q.is_empty() {
        return 100;
    }
    if text.is_empty() {
        return 0;
    }

    let id_like = is_identifier_like(q);
    if eq_ignore_ascii(text, q) {
        return if id_like { 120 } else { 110 };
    }
    if starts_with_ignore_ascii(text, q) {
        return if id_like { 105 } else { 100 };
    }

    // Token scan (whitespace and clinical punctuation delimited)
    let mut best_token_score = 0;
    let mut i = 0usize;
    while i < text.len() {
        while i < text.len() && is_sep(text[i]) {
            i += 1;
        }
        let start = i;
        while i < text.len() && !is_sep(text[i]) {
            i += 1;
        }
        if start < i {
            let tok = &text[start..i];
            if eq_ignore_ascii(tok, q) {
                best_token_score = max(best_token_score, if id_like { 105 } else { 95 });
            } else if starts_with_ignore_ascii(tok, q) {
                best_token_score = max(best_token_score, if id_like { 90 } else { 80 });
            }
        }
    }
    if best_token_score > 0 {
        return best_token_score;
    }

    if let Some(_idx) = find_ignore_ascii(text, q) {
        return if id_like { 72 } else { 60 };
    }

    if id_like {
        return 0;
    }

    subsequence_score(text, q)
}

fn score_slices(raw_q: &[u8], raw_text: &[u8]) -> i32 {
    let q = trim_ascii(raw_q);
    if q.is_empty() {
        return 100;
    }
    let text = trim_ascii(raw_text);
    if text.is_empty() {
        return 0;
    }

    // Fast path for single-token query
    let mut has_space = false;
    for &b in q {
        if is_ws(b) {
            has_space = true;
            break;
        }
    }
    if !has_space {
        return score_single_token(q, text);
    }

    // Multi-token query: first check full-phrase score, then require every token to match
    let direct = score_single_token(q, text);
    if direct >= 100 {
        return direct;
    }

    let mut sum = 0i32;
    let mut tok_count = 0i32;
    let mut i = 0usize;
    while i < q.len() {
        while i < q.len() && is_ws(q[i]) {
            i += 1;
        }
        let start = i;
        while i < q.len() && !is_ws(q[i]) {
            i += 1;
        }
        if start < i {
            let s = score_single_token(&q[start..i], text);
            if s == 0 {
                return 0;
            }
            sum += s;
            tok_count += 1;
        }
    }
    if tok_count == 0 {
        100
    } else {
        max(direct, sum / tok_count)
    }
}

/// Case-insensitive clinical fuzzy scorer with prefix, token, substring, subsequence & phone/file# boost.
#[no_mangle]
pub extern "C" fn score_match(
    q_ptr: *const u8,
    q_len: usize,
    text_ptr: *const u8,
    text_len: usize,
) -> i32 {
    let q = if q_ptr.is_null() || q_len == 0 {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(q_ptr, q_len) }
    };
    let text = if text_ptr.is_null() || text_len == 0 {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(text_ptr, text_len) }
    };
    score_slices(q, text)
}

/// Filters and ranks up to thousands of packed records in one WASM call.
///
/// `packed_strings_ptr` layout: `count` consecutive records, each `[len_lo, len_hi, utf8_bytes...]`.
/// `meta_flags_ptr` layout: `count` `u32` bitmasks; record matches when `(flags & facet_mask) == facet_mask`.
/// Writes matching indices into `out_indices_ptr` and scores into `out_scores_ptr` sorted by score DESC, index ASC.
#[no_mangle]
pub extern "C" fn filter_score_records(
    q_ptr: *const u8,
    q_len: usize,
    meta_flags_ptr: *const u32,
    packed_strings_ptr: *const u8,
    count: usize,
    facet_mask: u32,
    out_indices_ptr: *mut u32,
    out_scores_ptr: *mut i32,
) -> i32 {
    if count == 0 || packed_strings_ptr.is_null() || out_indices_ptr.is_null() || out_scores_ptr.is_null() {
        return 0;
    }

    let q_raw = if q_ptr.is_null() || q_len == 0 {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(q_ptr, q_len) }
    };
    let q = trim_ascii(q_raw);

    let flags = if meta_flags_ptr.is_null() {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(meta_flags_ptr, count) }
    };
    let out_indices = unsafe { slice::from_raw_parts_mut(out_indices_ptr, count) };
    let out_scores = unsafe { slice::from_raw_parts_mut(out_scores_ptr, count) };

    let mut matched: usize = 0;
    let mut cursor = packed_strings_ptr;
    let mut i: usize = 0;

    while i < count {
        let len_bytes = unsafe { slice::from_raw_parts(cursor, 2) };
        let rec_len = (len_bytes[0] as usize) | ((len_bytes[1] as usize) << 8);
        let text_slice = if rec_len > 0 {
            unsafe { slice::from_raw_parts(cursor.add(2), rec_len) }
        } else {
            &[][..]
        };
        cursor = unsafe { cursor.add(2 + rec_len) };

        let rec_flags = if i < flags.len() { flags[i] } else { 0 };
        let facet_ok = facet_mask == 0 || (rec_flags & facet_mask) == facet_mask;

        if facet_ok {
            let score = if q.is_empty() { 100 } else { score_slices(q, text_slice) };
            if score > 0 {
                // Insertion sort keeps results sorted by score DESC, index ASC without heap alloc.
                let mut pos = matched;
                while pos > 0 {
                    let prev_score = out_scores[pos - 1];
                    let prev_idx = out_indices[pos - 1];
                    if score > prev_score || (score == prev_score && (i as u32) < prev_idx) {
                        out_scores[pos] = prev_score;
                        out_indices[pos] = prev_idx;
                        pos -= 1;
                    } else {
                        break;
                    }
                }
                out_scores[pos] = score;
                out_indices[pos] = i as u32;
                matched += 1;
            }
        }
        i += 1;
    }

    matched as i32
}

/// Computes slot visibility & open/booked tallies in one pass.
///
/// Return value packing (`i32`):
/// - bits `0..=9` (`& 0x3FF`): visible count matching `target_period` & `include_booked`
/// - bits `10..=19` (`& 0x3FF`): open count in `target_period`
/// - bits `20..=29` (`& 0x3FF`): booked count in `target_period`
#[no_mangle]
pub extern "C" fn filter_slots_mask(
    slot_periods_ptr: *const u8,
    slot_booked_ptr: *const u8,
    count: usize,
    target_period: u8,
    include_booked: u8,
) -> i32 {
    if count == 0 || slot_periods_ptr.is_null() {
        return 0;
    }
    let periods = unsafe { slice::from_raw_parts(slot_periods_ptr, count) };
    let booked = if slot_booked_ptr.is_null() {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(slot_booked_ptr, count) }
    };

    let mut visible_count: u32 = 0;
    let mut open_count: u32 = 0;
    let mut booked_count: u32 = 0;

    let mut i = 0;
    while i < count {
        let p = periods[i];
        let is_booked = i < booked.len() && booked[i] != 0;
        if target_period == 0 || p == target_period {
            if is_booked {
                booked_count += 1;
                if include_booked != 0 {
                    visible_count += 1;
                }
            } else {
                open_count += 1;
                visible_count += 1;
            }
        }
        i += 1;
    }

    ((visible_count.min(1023))
        | ((open_count.min(1023)) << 10)
        | ((booked_count.min(1023)) << 20)) as i32
}

/// Extended slot filter writing 32-bit visibility bitmask words (`mask[0]` slots 0..31, `mask[1]` slots 32..63, ...).
#[no_mangle]
pub extern "C" fn filter_slots_detail(
    slot_periods_ptr: *const u8,
    slot_booked_ptr: *const u8,
    count: usize,
    target_period: u8,
    include_booked: u8,
    out_masks_ptr: *mut u32,
    out_masks_words: usize,
) -> i32 {
    let packed = filter_slots_mask(slot_periods_ptr, slot_booked_ptr, count, target_period, include_booked);
    if count == 0 || slot_periods_ptr.is_null() || out_masks_ptr.is_null() || out_masks_words == 0 {
        return packed;
    }
    let periods = unsafe { slice::from_raw_parts(slot_periods_ptr, count) };
    let booked = if slot_booked_ptr.is_null() {
        &[][..]
    } else {
        unsafe { slice::from_raw_parts(slot_booked_ptr, count) }
    };
    let out_masks = unsafe { slice::from_raw_parts_mut(out_masks_ptr, out_masks_words) };
    let mut w = 0;
    while w < out_masks.len() {
        out_masks[w] = 0;
        w += 1;
    }
    let mut i = 0;
    while i < count {
        let word_idx = i / 32;
        if word_idx >= out_masks.len() {
            break;
        }
        let p = periods[i];
        let is_booked = i < booked.len() && booked[i] != 0;
        if (target_period == 0 || p == target_period) && (!is_booked || include_booked != 0) {
            out_masks[word_idx] |= 1u32 << (i % 32);
        }
        i += 1;
    }
    packed
}

/// Summarizes a 32-bit FDI permanent odontogram bitmask.
///
/// Bit layout:
/// - bits `0..=15`: Upper arch (`18..11`, `21..28`)
/// - bits `16..=31`: Lower arch (`48..41`, `31..38`)
///
/// Return value packing (`u32`):
/// - bits `0..=7`: total selected teeth (`0..=32`)
/// - bits `8..=15`: upper arch count (`0..=16`)
/// - bits `16..=23`: lower arch count (`0..=16`)
#[no_mangle]
pub extern "C" fn summarize_teeth_mask(teeth_bitmask_u32: u32) -> u32 {
    let upper = (teeth_bitmask_u32 & 0x0000_FFFF).count_ones();
    let lower = (teeth_bitmask_u32 >> 16).count_ones();
    let total = upper + lower;
    (total & 0xFF) | ((upper & 0xFF) << 8) | ((lower & 0xFF) << 16)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack_records(items: &[&str]) -> Vec<u8> {
        let mut out = Vec::new();
        for s in items {
            let b = s.as_bytes();
            let len = b.len() as u16;
            out.push((len & 0xFF) as u8);
            out.push((len >> 8) as u8);
            out.extend_from_slice(b);
        }
        out
    }

    #[test]
    fn test_net_amount_edge_cases() {
        assert_eq!(net_amount(3500, 500), 3000);
        assert_eq!(net_amount(1000, 1000), 0); // 100% discount
        assert_eq!(net_amount(1000, 1500), 0); // >100% discount clamped
        assert_eq!(net_amount(1000, -200), 1000); // negative discount ignored
        assert_eq!(net_amount(-500, 100), 0); // negative gross clamped
        assert_eq!(net_amount(i32::MAX, 0), i32::MAX);
    }

    #[test]
    fn test_sum_pending_balances_and_overflow() {
        assert_eq!(sum_pending(core::ptr::null(), 0), 0);
        let pairs = [4500, 1500, 800, 0, 1000, 1500, -200, 0];
        // 3000 + 800 + 0 (overpaid clamped) + 0 (negative clamped)
        assert_eq!(sum_pending(pairs.as_ptr(), 4), 3800);

        let large = [i32::MAX, 0, 100, 0];
        assert_eq!(sum_pending(large.as_ptr(), 2), i32::MAX);
    }

    #[test]
    fn test_batch_invoice_totals() {
        let mut g = -1;
        let mut d = -1;
        let mut n = -1;
        batch_invoice_totals(core::ptr::null(), core::ptr::null(), 0, &mut g, &mut d, &mut n);
        assert_eq!((g, d, n), (0, 0, 0));

        let costs = [3500, 1200, 800, -100];
        let discounts = [0, 200, 1000, 50]; // 1000 clamped to 800; -100 clamped to 0
        batch_invoice_totals(costs.as_ptr(), discounts.as_ptr(), 4, &mut g, &mut d, &mut n);
        assert_eq!((g, d, n), (5500, 1000, 4500));
    }

    #[test]
    fn test_score_match_case_prefix_token_fuzzy_and_phone_boost() {
        let empty = b"";
        let name = b"Ms. Yalini";
        assert_eq!(score_match(empty.as_ptr(), 0, name.as_ptr(), name.len()), 100);
        assert_eq!(score_match(b"yal".as_ptr(), 3, empty.as_ptr(), 0), 0);

        // Exact & prefix
        assert_eq!(score_match(b"Yalini".as_ptr(), 6, b"yalini".as_ptr(), 6), 110);
        assert_eq!(score_match(b"yal".as_ptr(), 3, b"Yalini".as_ptr(), 6), 100);

        // Token prefix vs substring vs subsequence vs miss
        let token_prefix = score_match(b"yal".as_ptr(), 3, b"Ms. Yalini".as_ptr(), 10);
        let substr = score_match(b"lin".as_ptr(), 3, b"Yalini".as_ptr(), 6);
        let subseq = score_match(b"yln".as_ptr(), 3, b"Yalini".as_ptr(), 6);
        let miss = score_match(b"xyz".as_ptr(), 3, b"Yalini".as_ptr(), 6);
        assert_eq!(token_prefix, 80);
        assert_eq!(substr, 60);
        assert!(subseq > 0 && subseq < substr);
        assert_eq!(miss, 0);

        // Phone / file# exact boost beats fuzzy name match
        let phone_exact = score_match(b"7241".as_ptr(), 4, b"Ms. Yalini 7548801024 7241".as_ptr(), 26);
        let phone_sub = score_match(b"7548".as_ptr(), 4, b"Ms. Yalini 7548801024 7241".as_ptr(), 26);
        assert!(phone_exact >= 100);
        assert!(phone_sub >= 90);

        // Multi-token query
        let multi = score_match(b"yal 7241".as_ptr(), 8, b"Ms. Yalini 7548801024 7241".as_ptr(), 26);
        assert!(multi >= 85);
        let multi_miss = score_match(b"yal 9999".as_ptr(), 8, b"Ms. Yalini 7548801024 7241".as_ptr(), 26);
        assert_eq!(multi_miss, 0);

        // Identifier / phone / file# must NOT scatter-match unrelated numbers via subsequence
        let file_exact = score_match(b"1001".as_ptr(), 4, b"Mr. Karthik Nair 9876543210 1001 2224001".as_ptr(), 40);
        let file_false = score_match(b"1001".as_ptr(), 4, b"Mr. Test Patient10 9876500112 1012 2224012".as_ptr(), 42);
        let phone_false = score_match(b"9876543210".as_ptr(), 10, b"Mr. Test Patient04 9876500104 1006 2224006".as_ptr(), 42);
        assert!(file_exact >= 100);
        assert_eq!(file_false, 0);
        assert_eq!(phone_false, 0);
    }

    #[test]
    fn test_filter_score_records_zero_and_multi() {
        let mut idx = [0u32; 4];
        let mut sc = [0i32; 4];
        assert_eq!(
            filter_score_records(b"a".as_ptr(), 1, core::ptr::null(), core::ptr::null(), 0, 0, idx.as_mut_ptr(), sc.as_mut_ptr()),
            0
        );

        let packed = pack_records(&[
            "Crown Zirconia Dentcare 9842210451",
            "Yalini RCT Coimbatore 7548801024",
            "Abraham Scaling Ooty 9842210451",
            "Yalini Deactivated Record",
        ]);
        // Bit 0 = active, Bit 1 = Coimbatore, Bit 2 = Ooty
        let flags: [u32; 4] = [0b011, 0b011, 0b101, 0b010];

        // Query "yal" + active facet (0b001) should return record 1 only
        let count = filter_score_records(
            b"yal".as_ptr(),
            3,
            flags.as_ptr(),
            packed.as_ptr(),
            4,
            0b001,
            idx.as_mut_ptr(),
            sc.as_mut_ptr(),
        );
        assert_eq!(count, 1);
        assert_eq!(idx[0], 1);
        assert!(sc[0] >= 100);

        // Empty query + Coimbatore facet (0b010) returns 0, 1, 3 in stable index order
        let coim_count = filter_score_records(
            core::ptr::null(),
            0,
            flags.as_ptr(),
            packed.as_ptr(),
            4,
            0b010,
            idx.as_mut_ptr(),
            sc.as_mut_ptr(),
        );
        assert_eq!(coim_count, 3);
        assert_eq!(&idx[..3], &[0, 1, 3]);
    }

    #[test]
    fn test_filter_slots_mask_48_daily_slots() {
        // 16 morning (1), 12 afternoon (2), 20 evening (3) = 48 slots
        let mut periods = [0u8; 48];
        let mut booked = [0u8; 48];
        for i in 0..48 {
            periods[i] = if i < 16 { 1 } else if i < 28 { 2 } else { 3 };
        }
        booked[2] = 1; // morning booked
        booked[20] = 1; // afternoon booked
        booked[40] = 1; // evening booked

        let all_incl = filter_slots_mask(periods.as_ptr(), booked.as_ptr(), 48, 0, 1);
        assert_eq!(all_incl & 0x3FF, 48);
        assert_eq!((all_incl >> 10) & 0x3FF, 45);
        assert_eq!((all_incl >> 20) & 0x3FF, 3);

        let even_open = filter_slots_mask(periods.as_ptr(), booked.as_ptr(), 48, 3, 0);
        assert_eq!(even_open & 0x3FF, 19);
        assert_eq!((even_open >> 10) & 0x3FF, 19);
        assert_eq!((even_open >> 20) & 0x3FF, 1);

        let mut masks = [0u32; 2];
        filter_slots_detail(periods.as_ptr(), booked.as_ptr(), 48, 3, 0, masks.as_mut_ptr(), 2);
        // Slots 28..31 are in mask[0], 32..47 (except 40) are in mask[1]
        assert_eq!(masks[0], 0xF000_0000);
        assert_eq!(masks[1], 0x0000_FFFF ^ (1 << (40 - 32)));
    }

    #[test]
    fn test_summarize_teeth_mask_32_fdi() {
        assert_eq!(summarize_teeth_mask(0), 0);
        // Full 32 teeth
        let full = summarize_teeth_mask(0xFFFF_FFFF);
        assert_eq!(full & 0xFF, 32);
        assert_eq!((full >> 8) & 0xFF, 16);
        assert_eq!((full >> 16) & 0xFF, 16);

        // 2 upper teeth (bits 2, 13) + 1 lower tooth (bit 18)
        let mask = (1u32 << 2) | (1u32 << 13) | (1u32 << 18);
        let summary = summarize_teeth_mask(mask);
        assert_eq!(summary & 0xFF, 3);
        assert_eq!((summary >> 8) & 0xFF, 2);
        assert_eq!((summary >> 16) & 0xFF, 1);
    }
}
