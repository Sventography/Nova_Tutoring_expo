-- Pending review only. Do not apply this file from the app or a deploy.
-- Apply it with or after the app release that enforces the same filter,
-- never before, and only with Eric's approval.
-- It rejects a new or changed public username or leaderboard display name
-- that fails the shared username filter. Rows already stored are not
-- rewritten: an update that leaves the name unchanged is allowed.
--
-- The word arrays are copied from shared/username_filter_words.json.
-- Staff names default to that file. Set nova.username_staff_names to a
-- comma-separated list to replace them. An empty value turns the staff
-- rule off.

begin;

create or replace function public.username_filter_fold(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  s text := lower(coalesce(raw, ''));
  pair text;
  mappings text[] := array[
    'i̇' || chr(1) || 'i',
    ' ' || chr(1) || ' ',
    '¨' || chr(1) || ' ',
    'ª' || chr(1) || 'a',
    '¯' || chr(1) || ' ',
    '²' || chr(1) || '2',
    '³' || chr(1) || '3',
    '´' || chr(1) || ' ',
    '¸' || chr(1) || ' ',
    '¹' || chr(1) || '1',
    'º' || chr(1) || 'o',
    'ß' || chr(1) || 'ss',
    'à' || chr(1) || 'a',
    'á' || chr(1) || 'a',
    'â' || chr(1) || 'a',
    'ã' || chr(1) || 'a',
    'ä' || chr(1) || 'a',
    'å' || chr(1) || 'a',
    'æ' || chr(1) || 'ae',
    'ç' || chr(1) || 'c',
    'è' || chr(1) || 'e',
    'é' || chr(1) || 'e',
    'ê' || chr(1) || 'e',
    'ë' || chr(1) || 'e',
    'ì' || chr(1) || 'i',
    'í' || chr(1) || 'i',
    'î' || chr(1) || 'i',
    'ï' || chr(1) || 'i',
    'ð' || chr(1) || 'd',
    'ñ' || chr(1) || 'n',
    'ò' || chr(1) || 'o',
    'ó' || chr(1) || 'o',
    'ô' || chr(1) || 'o',
    'õ' || chr(1) || 'o',
    'ö' || chr(1) || 'o',
    'ø' || chr(1) || 'o',
    'ù' || chr(1) || 'u',
    'ú' || chr(1) || 'u',
    'û' || chr(1) || 'u',
    'ü' || chr(1) || 'u',
    'ý' || chr(1) || 'y',
    'þ' || chr(1) || 'p',
    'ÿ' || chr(1) || 'y',
    'ā' || chr(1) || 'a',
    'ă' || chr(1) || 'a',
    'ą' || chr(1) || 'a',
    'ć' || chr(1) || 'c',
    'ĉ' || chr(1) || 'c',
    'ċ' || chr(1) || 'c',
    'č' || chr(1) || 'c',
    'ď' || chr(1) || 'd',
    'đ' || chr(1) || 'd',
    'ē' || chr(1) || 'e',
    'ĕ' || chr(1) || 'e',
    'ė' || chr(1) || 'e',
    'ę' || chr(1) || 'e',
    'ě' || chr(1) || 'e',
    'ĝ' || chr(1) || 'g',
    'ğ' || chr(1) || 'g',
    'ġ' || chr(1) || 'g',
    'ģ' || chr(1) || 'g',
    'ĥ' || chr(1) || 'h',
    'ĩ' || chr(1) || 'i',
    'ī' || chr(1) || 'i',
    'ĭ' || chr(1) || 'i',
    'į' || chr(1) || 'i',
    'ĳ' || chr(1) || 'ij',
    'ĵ' || chr(1) || 'j',
    'ķ' || chr(1) || 'k',
    'ĺ' || chr(1) || 'l',
    'ļ' || chr(1) || 'l',
    'ľ' || chr(1) || 'l',
    'ł' || chr(1) || 'l',
    'ń' || chr(1) || 'n',
    'ņ' || chr(1) || 'n',
    'ň' || chr(1) || 'n',
    'ŋ' || chr(1) || 'ng',
    'ō' || chr(1) || 'o',
    'ŏ' || chr(1) || 'o',
    'ő' || chr(1) || 'o',
    'œ' || chr(1) || 'oe',
    'ŕ' || chr(1) || 'r',
    'ŗ' || chr(1) || 'r',
    'ř' || chr(1) || 'r',
    'ś' || chr(1) || 's',
    'ŝ' || chr(1) || 's',
    'ş' || chr(1) || 's',
    'š' || chr(1) || 's',
    'ţ' || chr(1) || 't',
    'ť' || chr(1) || 't',
    'ũ' || chr(1) || 'u',
    'ū' || chr(1) || 'u',
    'ŭ' || chr(1) || 'u',
    'ů' || chr(1) || 'u',
    'ű' || chr(1) || 'u',
    'ų' || chr(1) || 'u',
    'ŵ' || chr(1) || 'w',
    'ŷ' || chr(1) || 'y',
    'ź' || chr(1) || 'z',
    'ż' || chr(1) || 'z',
    'ž' || chr(1) || 'z',
    'ſ' || chr(1) || 's',
    'ƒ' || chr(1) || 'f',
    'ơ' || chr(1) || 'o',
    'ư' || chr(1) || 'u',
    'ǆ' || chr(1) || 'dz',
    'ǉ' || chr(1) || 'lj',
    'ǌ' || chr(1) || 'nj',
    'ǎ' || chr(1) || 'a',
    'ǐ' || chr(1) || 'i',
    'ǒ' || chr(1) || 'o',
    'ǔ' || chr(1) || 'u',
    'ǖ' || chr(1) || 'u',
    'ǘ' || chr(1) || 'u',
    'ǚ' || chr(1) || 'u',
    'ǜ' || chr(1) || 'u',
    'ǟ' || chr(1) || 'a',
    'ǡ' || chr(1) || 'a',
    'ǣ' || chr(1) || 'ae',
    'ǧ' || chr(1) || 'g',
    'ǩ' || chr(1) || 'k',
    'ǫ' || chr(1) || 'o',
    'ǭ' || chr(1) || 'o',
    'ǰ' || chr(1) || 'j',
    'ǳ' || chr(1) || 'dz',
    'ǵ' || chr(1) || 'g',
    'ǹ' || chr(1) || 'n',
    'ǻ' || chr(1) || 'a',
    'ǽ' || chr(1) || 'ae',
    'ǿ' || chr(1) || 'o',
    'ȁ' || chr(1) || 'a',
    'ȃ' || chr(1) || 'a',
    'ȅ' || chr(1) || 'e',
    'ȇ' || chr(1) || 'e',
    'ȉ' || chr(1) || 'i',
    'ȋ' || chr(1) || 'i',
    'ȍ' || chr(1) || 'o',
    'ȏ' || chr(1) || 'o',
    'ȑ' || chr(1) || 'r',
    'ȓ' || chr(1) || 'r',
    'ȕ' || chr(1) || 'u',
    'ȗ' || chr(1) || 'u',
    'ș' || chr(1) || 's',
    'ț' || chr(1) || 't',
    'ȟ' || chr(1) || 'h',
    'ȧ' || chr(1) || 'a',
    'ȩ' || chr(1) || 'e',
    'ȫ' || chr(1) || 'o',
    'ȭ' || chr(1) || 'o',
    'ȯ' || chr(1) || 'o',
    'ȱ' || chr(1) || 'o',
    'ȳ' || chr(1) || 'y',
    'ɑ' || chr(1) || 'a',
    'ɡ' || chr(1) || 'g',
    'ʰ' || chr(1) || 'h',
    'ʲ' || chr(1) || 'j',
    'ʳ' || chr(1) || 'r',
    'ʷ' || chr(1) || 'w',
    'ʸ' || chr(1) || 'y',
    '˘' || chr(1) || ' ',
    '˙' || chr(1) || ' ',
    '˚' || chr(1) || ' ',
    '˛' || chr(1) || ' ',
    '˜' || chr(1) || ' ',
    '˝' || chr(1) || ' ',
    'ˡ' || chr(1) || 'l',
    'ˢ' || chr(1) || 's',
    'ˣ' || chr(1) || 'x',
    '̀' || chr(1) || '',
    '́' || chr(1) || '',
    '̂' || chr(1) || '',
    '̃' || chr(1) || '',
    '̄' || chr(1) || '',
    '̅' || chr(1) || '',
    '̆' || chr(1) || '',
    '̇' || chr(1) || '',
    '̈' || chr(1) || '',
    '̉' || chr(1) || '',
    '̊' || chr(1) || '',
    '̋' || chr(1) || '',
    '̌' || chr(1) || '',
    '̍' || chr(1) || '',
    '̎' || chr(1) || '',
    '̏' || chr(1) || '',
    '̐' || chr(1) || '',
    '̑' || chr(1) || '',
    '̒' || chr(1) || '',
    '̓' || chr(1) || '',
    '̔' || chr(1) || '',
    '̕' || chr(1) || '',
    '̖' || chr(1) || '',
    '̗' || chr(1) || '',
    '̘' || chr(1) || '',
    '̙' || chr(1) || '',
    '̚' || chr(1) || '',
    '̛' || chr(1) || '',
    '̜' || chr(1) || '',
    '̝' || chr(1) || '',
    '̞' || chr(1) || '',
    '̟' || chr(1) || '',
    '̠' || chr(1) || '',
    '̡' || chr(1) || '',
    '̢' || chr(1) || '',
    '̣' || chr(1) || '',
    '̤' || chr(1) || '',
    '̥' || chr(1) || '',
    '̦' || chr(1) || '',
    '̧' || chr(1) || '',
    '̨' || chr(1) || '',
    '̩' || chr(1) || '',
    '̪' || chr(1) || '',
    '̫' || chr(1) || '',
    '̬' || chr(1) || '',
    '̭' || chr(1) || '',
    '̮' || chr(1) || '',
    '̯' || chr(1) || '',
    '̰' || chr(1) || '',
    '̱' || chr(1) || '',
    '̲' || chr(1) || '',
    '̳' || chr(1) || '',
    '̴' || chr(1) || '',
    '̵' || chr(1) || '',
    '̶' || chr(1) || '',
    '̷' || chr(1) || '',
    '̸' || chr(1) || '',
    '̹' || chr(1) || '',
    '̺' || chr(1) || '',
    '̻' || chr(1) || '',
    '̼' || chr(1) || '',
    '̽' || chr(1) || '',
    '̾' || chr(1) || '',
    '̿' || chr(1) || '',
    '̀' || chr(1) || '',
    '́' || chr(1) || '',
    '͂' || chr(1) || '',
    '̓' || chr(1) || '',
    '̈́' || chr(1) || '',
    'ͅ' || chr(1) || '',
    '͆' || chr(1) || '',
    '͇' || chr(1) || '',
    '͈' || chr(1) || '',
    '͉' || chr(1) || '',
    '͊' || chr(1) || '',
    '͋' || chr(1) || '',
    '͌' || chr(1) || '',
    '͍' || chr(1) || '',
    '͎' || chr(1) || '',
    '͏' || chr(1) || '',
    '͐' || chr(1) || '',
    '͑' || chr(1) || '',
    '͒' || chr(1) || '',
    '͓' || chr(1) || '',
    '͔' || chr(1) || '',
    '͕' || chr(1) || '',
    '͖' || chr(1) || '',
    '͗' || chr(1) || '',
    '͘' || chr(1) || '',
    '͙' || chr(1) || '',
    '͚' || chr(1) || '',
    '͛' || chr(1) || '',
    '͜' || chr(1) || '',
    '͝' || chr(1) || '',
    '͞' || chr(1) || '',
    '͟' || chr(1) || '',
    '͠' || chr(1) || '',
    '͡' || chr(1) || '',
    '͢' || chr(1) || '',
    'ͣ' || chr(1) || '',
    'ͤ' || chr(1) || '',
    'ͥ' || chr(1) || '',
    'ͦ' || chr(1) || '',
    'ͧ' || chr(1) || '',
    'ͨ' || chr(1) || '',
    'ͩ' || chr(1) || '',
    'ͪ' || chr(1) || '',
    'ͫ' || chr(1) || '',
    'ͬ' || chr(1) || '',
    'ͭ' || chr(1) || '',
    'ͮ' || chr(1) || '',
    'ͯ' || chr(1) || '',
    'ͺ' || chr(1) || ' ',
    ';' || chr(1) || ';',
    '΄' || chr(1) || ' ',
    '΅' || chr(1) || ' ',
    'ΐ' || chr(1) || 'i',
    'ά' || chr(1) || 'a',
    'έ' || chr(1) || 'e',
    'ί' || chr(1) || 'i',
    'ΰ' || chr(1) || 'u',
    'α' || chr(1) || 'a',
    'ε' || chr(1) || 'e',
    'ι' || chr(1) || 'i',
    'κ' || chr(1) || 'k',
    'ν' || chr(1) || 'v',
    'ο' || chr(1) || 'o',
    'ρ' || chr(1) || 'p',
    'σ' || chr(1) || 'o',
    'τ' || chr(1) || 't',
    'υ' || chr(1) || 'u',
    'χ' || chr(1) || 'x',
    'ϊ' || chr(1) || 'i',
    'ϋ' || chr(1) || 'u',
    'ό' || chr(1) || 'o',
    'ύ' || chr(1) || 'u',
    'ϒ' || chr(1) || 'u',
    'ϓ' || chr(1) || 'u',
    'ϔ' || chr(1) || 'u',
    'ϰ' || chr(1) || 'k',
    'ϱ' || chr(1) || 'p',
    'ϲ' || chr(1) || 'o',
    'ϵ' || chr(1) || 'e',
    'а' || chr(1) || 'a',
    'в' || chr(1) || 'b',
    'е' || chr(1) || 'e',
    'к' || chr(1) || 'k',
    'м' || chr(1) || 'm',
    'н' || chr(1) || 'h',
    'о' || chr(1) || 'o',
    'р' || chr(1) || 'p',
    'с' || chr(1) || 'c',
    'т' || chr(1) || 't',
    'у' || chr(1) || 'y',
    'х' || chr(1) || 'x',
    'ѐ' || chr(1) || 'e',
    'ё' || chr(1) || 'e',
    'ѕ' || chr(1) || 's',
    'і' || chr(1) || 'i',
    'ї' || chr(1) || 'i',
    'ј' || chr(1) || 'j',
    'ќ' || chr(1) || 'k',
    'ў' || chr(1) || 'y',
    '҃' || chr(1) || '',
    '҄' || chr(1) || '',
    '҅' || chr(1) || '',
    '҆' || chr(1) || '',
    '҇' || chr(1) || '',
    'һ' || chr(1) || 'h',
    'ӑ' || chr(1) || 'a',
    'ӓ' || chr(1) || 'a',
    'ӗ' || chr(1) || 'e',
    'ӧ' || chr(1) || 'o',
    'ө' || chr(1) || 'o',
    'ӫ' || chr(1) || 'o',
    'ӯ' || chr(1) || 'y',
    'ӱ' || chr(1) || 'y',
    'ӳ' || chr(1) || 'y',
    'ḁ' || chr(1) || 'a',
    'ḃ' || chr(1) || 'b',
    'ḅ' || chr(1) || 'b',
    'ḇ' || chr(1) || 'b',
    'ḉ' || chr(1) || 'c',
    'ḋ' || chr(1) || 'd',
    'ḍ' || chr(1) || 'd',
    'ḏ' || chr(1) || 'd',
    'ḑ' || chr(1) || 'd',
    'ḓ' || chr(1) || 'd',
    'ḕ' || chr(1) || 'e',
    'ḗ' || chr(1) || 'e',
    'ḙ' || chr(1) || 'e',
    'ḛ' || chr(1) || 'e',
    'ḝ' || chr(1) || 'e',
    'ḟ' || chr(1) || 'f',
    'ḡ' || chr(1) || 'g',
    'ḣ' || chr(1) || 'h',
    'ḥ' || chr(1) || 'h',
    'ḧ' || chr(1) || 'h',
    'ḩ' || chr(1) || 'h',
    'ḫ' || chr(1) || 'h',
    'ḭ' || chr(1) || 'i',
    'ḯ' || chr(1) || 'i',
    'ḱ' || chr(1) || 'k',
    'ḳ' || chr(1) || 'k',
    'ḵ' || chr(1) || 'k',
    'ḷ' || chr(1) || 'l',
    'ḹ' || chr(1) || 'l',
    'ḻ' || chr(1) || 'l',
    'ḽ' || chr(1) || 'l',
    'ḿ' || chr(1) || 'm',
    'ṁ' || chr(1) || 'm',
    'ṃ' || chr(1) || 'm',
    'ṅ' || chr(1) || 'n',
    'ṇ' || chr(1) || 'n',
    'ṉ' || chr(1) || 'n',
    'ṋ' || chr(1) || 'n',
    'ṍ' || chr(1) || 'o',
    'ṏ' || chr(1) || 'o',
    'ṑ' || chr(1) || 'o',
    'ṓ' || chr(1) || 'o',
    'ṕ' || chr(1) || 'p',
    'ṗ' || chr(1) || 'p',
    'ṙ' || chr(1) || 'r',
    'ṛ' || chr(1) || 'r',
    'ṝ' || chr(1) || 'r',
    'ṟ' || chr(1) || 'r',
    'ṡ' || chr(1) || 's',
    'ṣ' || chr(1) || 's',
    'ṥ' || chr(1) || 's',
    'ṧ' || chr(1) || 's',
    'ṩ' || chr(1) || 's',
    'ṫ' || chr(1) || 't',
    'ṭ' || chr(1) || 't',
    'ṯ' || chr(1) || 't',
    'ṱ' || chr(1) || 't',
    'ṳ' || chr(1) || 'u',
    'ṵ' || chr(1) || 'u',
    'ṷ' || chr(1) || 'u',
    'ṹ' || chr(1) || 'u',
    'ṻ' || chr(1) || 'u',
    'ṽ' || chr(1) || 'v',
    'ṿ' || chr(1) || 'v',
    'ẁ' || chr(1) || 'w',
    'ẃ' || chr(1) || 'w',
    'ẅ' || chr(1) || 'w',
    'ẇ' || chr(1) || 'w',
    'ẉ' || chr(1) || 'w',
    'ẋ' || chr(1) || 'x',
    'ẍ' || chr(1) || 'x',
    'ẏ' || chr(1) || 'y',
    'ẑ' || chr(1) || 'z',
    'ẓ' || chr(1) || 'z',
    'ẕ' || chr(1) || 'z',
    'ẖ' || chr(1) || 'h',
    'ẗ' || chr(1) || 't',
    'ẘ' || chr(1) || 'w',
    'ẙ' || chr(1) || 'y',
    'ẛ' || chr(1) || 's',
    'ạ' || chr(1) || 'a',
    'ả' || chr(1) || 'a',
    'ấ' || chr(1) || 'a',
    'ầ' || chr(1) || 'a',
    'ẩ' || chr(1) || 'a',
    'ẫ' || chr(1) || 'a',
    'ậ' || chr(1) || 'a',
    'ắ' || chr(1) || 'a',
    'ằ' || chr(1) || 'a',
    'ẳ' || chr(1) || 'a',
    'ẵ' || chr(1) || 'a',
    'ặ' || chr(1) || 'a',
    'ẹ' || chr(1) || 'e',
    'ẻ' || chr(1) || 'e',
    'ẽ' || chr(1) || 'e',
    'ế' || chr(1) || 'e',
    'ề' || chr(1) || 'e',
    'ể' || chr(1) || 'e',
    'ễ' || chr(1) || 'e',
    'ệ' || chr(1) || 'e',
    'ỉ' || chr(1) || 'i',
    'ị' || chr(1) || 'i',
    'ọ' || chr(1) || 'o',
    'ỏ' || chr(1) || 'o',
    'ố' || chr(1) || 'o',
    'ồ' || chr(1) || 'o',
    'ổ' || chr(1) || 'o',
    'ỗ' || chr(1) || 'o',
    'ộ' || chr(1) || 'o',
    'ớ' || chr(1) || 'o',
    'ờ' || chr(1) || 'o',
    'ở' || chr(1) || 'o',
    'ỡ' || chr(1) || 'o',
    'ợ' || chr(1) || 'o',
    'ụ' || chr(1) || 'u',
    'ủ' || chr(1) || 'u',
    'ứ' || chr(1) || 'u',
    'ừ' || chr(1) || 'u',
    'ử' || chr(1) || 'u',
    'ữ' || chr(1) || 'u',
    'ự' || chr(1) || 'u',
    'ỳ' || chr(1) || 'y',
    'ỵ' || chr(1) || 'y',
    'ỷ' || chr(1) || 'y',
    'ỹ' || chr(1) || 'y',
    '℀' || chr(1) || 'a/c',
    '℁' || chr(1) || 'a/s',
    'ℂ' || chr(1) || 'c',
    '℅' || chr(1) || 'c/o',
    '℆' || chr(1) || 'c/u',
    'ℊ' || chr(1) || 'g',
    'ℋ' || chr(1) || 'h',
    'ℌ' || chr(1) || 'h',
    'ℍ' || chr(1) || 'h',
    'ℎ' || chr(1) || 'h',
    'ℐ' || chr(1) || 'i',
    'ℑ' || chr(1) || 'i',
    'ℒ' || chr(1) || 'l',
    'ℓ' || chr(1) || 'l',
    'ℕ' || chr(1) || 'n',
    '№' || chr(1) || 'no',
    'ℙ' || chr(1) || 'p',
    'ℚ' || chr(1) || 'q',
    'ℛ' || chr(1) || 'r',
    'ℜ' || chr(1) || 'r',
    'ℝ' || chr(1) || 'r',
    '℠' || chr(1) || 'sm',
    '℡' || chr(1) || 'tel',
    '™' || chr(1) || 'tm',
    'ℤ' || chr(1) || 'z',
    'ℨ' || chr(1) || 'z',
    'ℬ' || chr(1) || 'b',
    'ℭ' || chr(1) || 'c',
    'ℯ' || chr(1) || 'e',
    'ℰ' || chr(1) || 'e',
    'ℱ' || chr(1) || 'f',
    'ℳ' || chr(1) || 'm',
    'ℴ' || chr(1) || 'o',
    'ℹ' || chr(1) || 'i',
    '℻' || chr(1) || 'fax',
    'ⅅ' || chr(1) || 'd',
    'ⅆ' || chr(1) || 'd',
    'ⅇ' || chr(1) || 'e',
    'ⅈ' || chr(1) || 'i',
    'ⅉ' || chr(1) || 'j',
    '！' || chr(1) || '!',
    '＂' || chr(1) || '"',
    '＃' || chr(1) || '#',
    '＄' || chr(1) || '$',
    '％' || chr(1) || '%',
    '＆' || chr(1) || '&',
    '＇' || chr(1) || '''',
    '（' || chr(1) || '(',
    '）' || chr(1) || ')',
    '＊' || chr(1) || '*',
    '＋' || chr(1) || '+',
    '，' || chr(1) || ',',
    '－' || chr(1) || '-',
    '．' || chr(1) || '.',
    '／' || chr(1) || '/',
    '０' || chr(1) || '0',
    '１' || chr(1) || '1',
    '２' || chr(1) || '2',
    '３' || chr(1) || '3',
    '４' || chr(1) || '4',
    '５' || chr(1) || '5',
    '６' || chr(1) || '6',
    '７' || chr(1) || '7',
    '８' || chr(1) || '8',
    '９' || chr(1) || '9',
    '：' || chr(1) || ':',
    '；' || chr(1) || ';',
    '＜' || chr(1) || '<',
    '＝' || chr(1) || '=',
    '＞' || chr(1) || '>',
    '？' || chr(1) || '?',
    '＠' || chr(1) || '@',
    '［' || chr(1) || '[',
    '＼' || chr(1) || '\',
    '］' || chr(1) || ']',
    '＾' || chr(1) || '^',
    '＿' || chr(1) || '_',
    '｀' || chr(1) || '`',
    'ａ' || chr(1) || 'a',
    'ｂ' || chr(1) || 'b',
    'ｃ' || chr(1) || 'c',
    'ｄ' || chr(1) || 'd',
    'ｅ' || chr(1) || 'e',
    'ｆ' || chr(1) || 'f',
    'ｇ' || chr(1) || 'g',
    'ｈ' || chr(1) || 'h',
    'ｉ' || chr(1) || 'i',
    'ｊ' || chr(1) || 'j',
    'ｋ' || chr(1) || 'k',
    'ｌ' || chr(1) || 'l',
    'ｍ' || chr(1) || 'm',
    'ｎ' || chr(1) || 'n',
    'ｏ' || chr(1) || 'o',
    'ｐ' || chr(1) || 'p',
    'ｑ' || chr(1) || 'q',
    'ｒ' || chr(1) || 'r',
    'ｓ' || chr(1) || 's',
    'ｔ' || chr(1) || 't',
    'ｕ' || chr(1) || 'u',
    'ｖ' || chr(1) || 'v',
    'ｗ' || chr(1) || 'w',
    'ｘ' || chr(1) || 'x',
    'ｙ' || chr(1) || 'y',
    'ｚ' || chr(1) || 'z',
    '｛' || chr(1) || '{',
    '｜' || chr(1) || '|',
    '｝' || chr(1) || '}',
    '～' || chr(1) || '~',
    'ﾞ' || chr(1) || '',
    'ﾟ' || chr(1) || '',
    '￣' || chr(1) || ' '
  ];
begin
  foreach pair in array mappings loop
    s := replace(s, split_part(pair, chr(1), 1), split_part(pair, chr(1), 2));
  end loop;
  s := regexp_replace(s, '[' || chr(768) || '-' || chr(879) || ']', '', 'g');
  return s;
end;
$fn$;

create or replace function public.username_filter_digraphs(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  previous text := null;
  current text := coalesce(raw, '');
begin
  while previous is distinct from current loop
    previous := current;
    current := replace(replace(current, 'ph', 'f'), 'ck', 'k');
  end loop;
  return current;
end;
$fn$;

create or replace function public.username_filter_collapse(raw text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select regexp_replace(coalesce(raw, ''), '(.)\1+', '\1', 'g');
$fn$;

create or replace function public.username_filter_tokens(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  folded text := public.username_filter_fold(raw);
  i integer;
  ch text;
  separators text := ' _-.' || chr(9) || chr(10) || chr(13) || chr(39) || chr(96)
    || chr(8216) || chr(8217) || chr(183) || chr(8226) || chr(160)
    || chr(8203) || chr(8204) || chr(8205) || chr(65279) || ',/\';
  out text := '';
begin
  for i in 1..char_length(folded) loop
    ch := substr(folded, i, 1);
    if position(ch in '1!|') > 0 or ch = chr(161) or ch = chr(8739) or ch = chr(448) or ch = chr(9474) then
      out := out || '~';
    elsif ch = '0' then out := out || 'o';
    elsif ch = '@' or ch = '4' then out := out || 'a';
    elsif ch = '3' or ch = chr(8364) then out := out || 'e';
    elsif ch = '5' or ch = '$' then out := out || 's';
    elsif ch = '7' or ch = '+' then out := out || 't';
    elsif ch = '8' then out := out || 'b';
    elsif ch = '6' then out := out || '^';
    elsif ch = '9' then out := out || 'g';
    elsif ch ~ '^[a-z]$' then
      out := out || ch;
    elsif position(ch in separators) > 0 or ch ~ '^[0-9]$' then
      null;
    elsif ascii(ch) < 128 and ch <> '*' and ch <> '#' then
      null;
    else
      out := out || '*';
    end if;
  end loop;
  return out;
end;
$fn$;

create or replace function public.username_filter_expand(tokens text, fill_wild boolean)
returns setof text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  capped text := '';
  kept integer := 0;
  kept_six integer := 0;
  i integer;
  ch text;
  queue text[];
  item text;
  pos integer;
  marker text;
  letter integer;
begin
  for i in 1..char_length(coalesce(tokens, '')) loop
    ch := substr(tokens, i, 1);
    if ch = '~' then
      kept := kept + 1;
      capped := capped || case when kept <= 8 then '~' else 'i' end;
    elsif ch = '^' then
      kept_six := kept_six + 1;
      capped := capped || case when kept_six <= 8 then '^' else 'g' end;
    else
      capped := capped || ch;
    end if;
  end loop;

  queue := array[capped];
  while coalesce(array_length(queue, 1), 0) > 0 loop
    item := queue[1];
    if coalesce(array_length(queue, 1), 0) = 1 then
      queue := array[]::text[];
    else
      queue := queue[2:array_length(queue, 1)];
    end if;
    pos := 0;
    marker := null;
    for i in 1..char_length(item) loop
      ch := substr(item, i, 1);
      if ch = '~' or ch = '*' or ch = '^' then
        pos := i;
        marker := ch;
        exit;
      end if;
    end loop;
    if pos = 0 then
      return next item;
    elsif marker = '~' then
      queue := queue || (substr(item, 1, pos - 1) || 'i' || substr(item, pos + 1));
      queue := queue || (substr(item, 1, pos - 1) || 'l' || substr(item, pos + 1));
    elsif marker = '^' then
      queue := queue || (substr(item, 1, pos - 1) || 'g' || substr(item, pos + 1));
      queue := queue || (substr(item, 1, pos - 1) || 'b' || substr(item, pos + 1));
    elsif fill_wild then
      for letter in 97..122 loop
        queue := queue || (substr(item, 1, pos - 1) || chr(letter) || substr(item, pos + 1));
      end loop;
    else
      queue := queue || (substr(item, 1, pos - 1) || substr(item, pos + 1));
    end if;
  end loop;
end;
$fn$;

create or replace function public.username_filter_ph(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  previous text := null;
  current text := coalesce(raw, '');
begin
  while previous is distinct from current loop
    previous := current;
    current := replace(current, 'ph', 'f');
  end loop;
  return current;
end;
$fn$;

create or replace function public.username_filter_ck(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  previous text := null;
  current text := coalesce(raw, '');
begin
  while previous is distinct from current loop
    previous := current;
    current := replace(current, 'ck', 'k');
  end loop;
  return current;
end;
$fn$;

create or replace function public.username_filter_candidates(raw text)
returns setof text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  tokens text := public.username_filter_tokens(raw);
  wilds integer := char_length(tokens) - char_length(replace(tokens, '*', ''));
begin
  if wilds between 1 and 2 then
    return query
      select distinct form
      from (
        select item as form
        from (
          select public.username_filter_expand(replace(tokens, '*', ''), false) as item
          union all
          select public.username_filter_expand(tokens, true) as item
        ) expanded
        union all
        select public.username_filter_ph(item) as form
        from (
          select public.username_filter_expand(replace(tokens, '*', ''), false) as item
          union all
          select public.username_filter_expand(tokens, true) as item
        ) expanded
        union all
        select public.username_filter_ck(public.username_filter_ph(item))
        from (
          select public.username_filter_expand(replace(tokens, '*', ''), false) as item
          union all
          select public.username_filter_expand(tokens, true) as item
        ) expanded
      ) forms;
  else
    return query
      select distinct form
      from (
        select item as form
        from (select public.username_filter_expand(replace(tokens, '*', ''), false) as item) expanded
        union all
        select public.username_filter_ph(item) as form
        from (select public.username_filter_expand(replace(tokens, '*', ''), false) as item) expanded
        union all
        select public.username_filter_ck(public.username_filter_ph(item))
        from (select public.username_filter_expand(replace(tokens, '*', ''), false) as item) expanded
      ) forms;
  end if;
end;
$fn$;

create or replace function public.username_filter_letters(raw text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select replace(replace(replace(public.username_filter_tokens(coalesce(raw, '')), '~', ''), '^', ''), '*', '');
$fn$;

create or replace function public.username_filter_pattern(term text, exact boolean default false)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  letters text := public.username_filter_letters(term);
  norm text;
  i integer := 1;
  j integer;
  count integer;
  out text := '';
begin
  -- Length is fixed before ck→k so "fck" is kept instead of shrinking to "fk".
  if char_length(letters) < 3 then
    return '';
  end if;
  norm := public.username_filter_ph(letters);
  while i <= char_length(norm) loop
    j := i;
    while j < char_length(norm) and substr(norm, j + 1, 1) = substr(norm, i, 1) loop
      j := j + 1;
    end loop;
    count := j - i + 1;
    if exact then
      out := out || substr(norm, i, 1) || '{' || count || '}';
    else
      out := out || substr(norm, i, 1) || '{' || count || ',}?';
    end if;
    i := j + 1;
  end loop;
  return out;
end;
$fn$;

create or replace function public.username_filter_pattern_ck(term text, exact boolean default false)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  letters text := public.username_filter_ph(public.username_filter_letters(term));
  norm text;
  i integer := 1;
  j integer;
  count integer;
  out text := '';
begin
  if char_length(public.username_filter_letters(term)) < 3 then
    return '';
  end if;
  norm := public.username_filter_ck(letters);
  if char_length(norm) < 3 or norm = letters then
    return '';
  end if;
  while i <= char_length(norm) loop
    j := i;
    while j < char_length(norm) and substr(norm, j + 1, 1) = substr(norm, i, 1) loop
      j := j + 1;
    end loop;
    count := j - i + 1;
    if exact then
      out := out || substr(norm, i, 1) || '{' || count || '}';
    else
      out := out || substr(norm, i, 1) || '{' || count || ',}?';
    end if;
    i := j + 1;
  end loop;
  return out;
end;
$fn$;

create or replace function public.username_filter_staff_core(raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  folded text := public.username_filter_fold(raw);
  separators text := ' _-.' || chr(9) || chr(10) || chr(13) || chr(39) || chr(96)
    || chr(8216) || chr(8217) || chr(183) || chr(8226) || chr(160)
    || chr(8203) || chr(8204) || chr(8205) || chr(65279) || ',/\';
  i integer;
  ch text;
  kind text;
  val text;
  kinds text[] := array[]::text[];
  vals text[] := array[]::text[];
  n integer;
  letters text := '';
  affixes text[] := array['official', 'staff', 'team', 'real', 'bot', 'the', 'hq'];
  affix text;
  changed boolean := true;
begin
  for i in 1..char_length(folded) loop
    ch := substr(folded, i, 1);
    if position(ch in separators) > 0 or (ascii(ch) < 32) then
      continue;
    end if;
    if ch = '0' then
      kinds := array_append(kinds, 'D');
      vals := array_append(vals, 'o');
    elsif ch ~ '^[0-9]$' or position(ch in '1!|') > 0
      or ch = chr(161) or ch = chr(8739) or ch = chr(448) or ch = chr(9474) then
      val := case ch
        when '1' then 'i' when '!' then 'i' when '|' then 'i'
        when '3' then 'e' when '4' then 'a' when '5' then 's'
        when '6' then 'g' when '7' then 't' when '8' then 'b'
        when '9' then 'g' else 'i' end;
      if ch = '2' then val := ''; end if;
      kinds := array_append(kinds, 'D');
      vals := array_append(vals, val);
    elsif ch = '@' or ch = '4' then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, 'a');
    elsif ch = '3' or ch = chr(8364) then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, 'e');
    elsif ch = '5' or ch = '$' then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, 's');
    elsif ch = '7' or ch = '+' then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, 't');
    elsif ch = '8' then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, 'b');
    elsif ch ~ '^[a-z]$' then
      kinds := array_append(kinds, 'L'); vals := array_append(vals, ch);
    end if;
  end loop;
  while coalesce(array_length(kinds, 1), 0) > 0 and kinds[1] = 'D' loop
    kinds := kinds[2:array_length(kinds, 1)];
    vals := vals[2:array_length(vals, 1)];
  end loop;
  while coalesce(array_length(kinds, 1), 0) > 0 and kinds[array_length(kinds, 1)] = 'D' loop
    n := array_length(kinds, 1);
    kinds := kinds[1:n - 1];
    vals := vals[1:n - 1];
  end loop;
  for i in 1..coalesce(array_length(vals, 1), 0) loop
    letters := letters || vals[i];
  end loop;
  while changed and letters <> '' loop
    changed := false;
    foreach affix in array affixes loop
      if left(letters, char_length(affix)) = affix and char_length(letters) > char_length(affix) then
        letters := substr(letters, char_length(affix) + 1);
        changed := true;
        exit;
      end if;
      if right(letters, char_length(affix)) = affix and char_length(letters) > char_length(affix) then
        letters := left(letters, char_length(letters) - char_length(affix));
        changed := true;
        exit;
      end if;
    end loop;
  end loop;
  return letters;
end;
$fn$;

create or replace function public.username_filter_staff_parts(raw text)
returns setof text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  folded text := public.username_filter_fold(raw);
  separators text := ' _-.' || chr(9) || chr(10) || chr(13) || chr(39) || chr(96)
    || chr(8216) || chr(8217) || chr(183) || chr(8226) || chr(160)
    || chr(8203) || chr(8204) || chr(8205) || chr(65279) || ',/\';
  i integer;
  ch text;
  mapped text;
  buf text := '';
begin
  for i in 1..char_length(folded) loop
    ch := substr(folded, i, 1);
    if position(ch in separators) > 0 or ascii(ch) < 32 then
      if buf <> '' then
        return next buf;
        buf := '';
      end if;
      continue;
    end if;
    mapped := null;
    if ch = '0' then
      mapped := 'o';
    elsif ch ~ '^[0-9]$' or position(ch in '1!|') > 0
      or ch = chr(161) or ch = chr(8739) or ch = chr(448) or ch = chr(9474) then
      mapped := case ch
        when '1' then 'i' when '!' then 'i' when '|' then 'i'
        when '3' then 'e' when '4' then 'a' when '5' then 's'
        when '6' then 'g' when '7' then 't' when '8' then 'b'
        when '9' then 'g' else 'i' end;
      if ch = '2' then mapped := ''; end if;
    elsif ch = '@' or ch = '4' then
      mapped := 'a';
    elsif ch = '3' or ch = chr(8364) then
      mapped := 'e';
    elsif ch = '5' or ch = '$' then
      mapped := 's';
    elsif ch = '7' or ch = '+' then
      mapped := 't';
    elsif ch = '8' then
      mapped := 'b';
    elsif ch ~ '^[a-z]$' then
      mapped := ch;
    elsif ch ~ '^[[:punct:]]$' then
      if buf <> '' then
        return next buf;
        buf := '';
      end if;
      continue;
    else
      continue;
    end if;
    if mapped is not null and mapped <> '' then
      buf := buf || mapped;
    end if;
  end loop;
  if buf <> '' then
    return next buf;
  end if;
end;
$fn$;

create or replace function public.username_filter_spans(corpus text, pattern text)
returns table(start_at integer, end_at integer)
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  pos integer := 1;
  rel integer;
  abs_pos integer;
  matched text;
begin
  if pattern is null or pattern = '' or corpus is null or corpus = '' then
    return;
  end if;
  loop
    exit when pos > char_length(corpus);
    rel := regexp_instr(substr(corpus, pos), pattern);
    exit when rel = 0;
    abs_pos := pos + rel - 1;
    matched := (regexp_match(substr(corpus, abs_pos), pattern))[1];
    exit when matched is null or matched = '';
    start_at := abs_pos;
    end_at := abs_pos + char_length(matched);
    return next;
    pos := abs_pos + 1;
  end loop;
end;
$fn$;

create or replace function public.username_filter_boundary(raw text, blocked text[])
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  term text;
  pattern text;
  spans_start integer[] := array[]::integer[];
  spans_end integer[] := array[]::integer[];
  span_start integer;
  span_end integer;
  i integer := 1;
  j integer;
  n integer;
  out text := '';
  on_boundary boolean;
begin
  if raw is null or position('ph' in coalesce(raw, '')) = 0 then
    return coalesce(raw, '');
  end if;
  foreach term in array blocked loop
    pattern := public.username_filter_pattern(term);
    if pattern <> '' then
      for span_start, span_end in
        select start_at, end_at from public.username_filter_spans(raw, pattern)
      loop
        spans_start := array_append(spans_start, span_start);
        spans_end := array_append(spans_end, span_end);
      end loop;
    end if;
    pattern := public.username_filter_pattern_ck(term);
    if pattern <> '' then
      for span_start, span_end in
        select start_at, end_at from public.username_filter_spans(raw, pattern)
      loop
        spans_start := array_append(spans_start, span_start);
        spans_end := array_append(spans_end, span_end);
      end loop;
    end if;
  end loop;
  n := char_length(raw);
  while i <= n loop
    if i < n and substr(raw, i, 2) = 'ph' then
      on_boundary := false;
      for j in 1..coalesce(array_length(spans_start, 1), 0) loop
        if spans_end[j] = i + 1
           or (spans_start[j] = i + 1 and spans_end[j] = n + 1) then
          on_boundary := true;
          exit;
        end if;
      end loop;
      if on_boundary then
        out := out || 'ph';
      else
        out := out || 'f';
      end if;
      i := i + 2;
    else
      out := out || substr(raw, i, 1);
      i := i + 1;
    end if;
  end loop;
  return out;
end;
$fn$;

create or replace function public.username_is_allowed(raw_name text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  blocked text[] := array[
    'fuck',
    'fucker',
    'fucking',
    'fucks',
    'motherfucker',
    'clusterfuck',
    'fcuk',
    'fck',
    'shit',
    'shitty',
    'shithead',
    'bullshit',
    'dipshit',
    'apeshit',
    'bitch',
    'bitches',
    'bitchy',
    'biatch',
    'biotch',
    'ass',
    'asshole',
    'dumbass',
    'jackass',
    'badass',
    'fatass',
    'smartass',
    'damn',
    'damned',
    'dammit',
    'hell',
    'crap',
    'crappy',
    'piss',
    'pissed',
    'bastard',
    'dick',
    'dicks',
    'dickhead',
    'cock',
    'cocks',
    'cocksucker',
    'cunt',
    'cunts',
    'pussy',
    'whore',
    'whores',
    'slut',
    'sluts',
    'slutty',
    'fag',
    'faggot',
    'faggots',
    'twat',
    'wank',
    'wanker',
    'bollocks',
    'bugger',
    'prick',
    'tit',
    'tits',
    'boob',
    'boobs',
    'hoe',
    'hoes',
    'douche',
    'jizz',
    'cum',
    'suck',
    'sucks',
    'sex',
    'sexy',
    'sexting',
    'porn',
    'porno',
    'pornstar',
    'anal',
    'anus',
    'nude',
    'nudity',
    'penis',
    'vagina',
    'orgasm',
    'horny',
    'dildo',
    'erotic',
    'xxx',
    'nipple',
    'semen',
    'hentai',
    'fetish',
    'blowjob',
    'handjob',
    'incest',
    'rape',
    'rapist',
    'raping',
    'boner',
    'clit',
    'masturbate',
    'nigg',
    'nigger',
    'nigga',
    'niggers',
    'niggas',
    'nigguh',
    'retard',
    'retarded',
    'spic',
    'kike',
    'chink',
    'gook',
    'wetback',
    'tranny',
    'dyke',
    'coon',
    'beaner',
    'jap',
    'cocaine',
    'coke',
    'heroin',
    'meth',
    'crack',
    'weed',
    'marijuana',
    'cannabis',
    'fentanyl',
    'xanax',
    'molly',
    'ecstasy',
    'opium',
    'shroom',
    'shrooms',
    'bong',
    'dope',
    'adderall',
    'percocet',
    'oxycontin',
    'oxycodone',
    'morphine',
    'methamphetamine',
    'ketamine',
    'vicodin',
    'lsd',
    'mdma',
    'hashish',
    'suicide',
    'suicidal',
    'kys',
    'kms',
    'selfharm',
    'killmyself',
    'cutmyself',
    'overdose',
    'unalive',
    'fvck',
    'fuq',
    'phuq',
    'fucc',
    'azz',
    'kunt',
    'c_nt',
    'shyt',
    'pusy',
    'pr0n',
    'niga',
    'niqa',
    'nika',
    'niqer',
    'niker',
    'niqaz',
    'nikaz',
    'niqq',
    'nikk',
    'secks',
    'pedo',
    'paedo',
    'nazi',
    'hitler',
    'kkk'
  ]::text[];
  allow_list text[] := array[
    'accumulate',
    'accumulation',
    'acdbentity',
    'adcock',
    'advertisement',
    'advertisements',
    'ambassador',
    'amethyst',
    'analiese',
    'analise',
    'anallese',
    'analog',
    'analyses',
    'analysis',
    'analyst',
    'analysts',
    'analytical',
    'analyze',
    'analyzed',
    'anastassia',
    'anestassia',
    'annalee',
    'annaliese',
    'ashton',
    'assault',
    'assembled',
    'assembly',
    'assess',
    'assessed',
    'assessing',
    'assessment',
    'assessments',
    'asset',
    'assets',
    'assign',
    'assigned',
    'assignment',
    'assignments',
    'assist',
    'assistance',
    'assistant',
    'assisted',
    'assists',
    'associate',
    'associated',
    'associates',
    'association',
    'associations',
    'assume',
    'assumed',
    'assumes',
    'assuming',
    'assumption',
    'assumptions',
    'assurance',
    'assure',
    'assured',
    'attitude',
    'attitudes',
    'atwater',
    'babcock',
    'banal',
    'basement',
    'bass',
    'bassett',
    'benedikta',
    'blunt',
    'bonner',
    'brass',
    'burdick',
    'canal',
    'canales',
    'cass',
    'cassandra',
    'cassandre',
    'cassandry',
    'cassaundra',
    'cassell',
    'cassette',
    'cassey',
    'cassi',
    'cassidy',
    'cassie',
    'cassondra',
    'cassy',
    'chassis',
    'chastity',
    'circumference',
    'circumstances',
    'class',
    'classes',
    'classic',
    'classical',
    'classmate',
    'classroom',
    'cockburn',
    'cockrell',
    'cocktail',
    'cocoon',
    'coker',
    'competition',
    'competitions',
    'competitive',
    'competitors',
    'conspicuous',
    'constitute',
    'constitutes',
    'constitution',
    'constitutional',
    'cook',
    'cookbook',
    'cooke',
    'cooked',
    'cookie',
    'cookies',
    'cooking',
    'cooks',
    'cooksey',
    'cooney',
    'cracked',
    'cracker',
    'crackers',
    'cracking',
    'crackle',
    'cucumber',
    'cummings',
    'cummins',
    'cumulative',
    'debugger',
    'debugging',
    'despicable',
    'dickens',
    'dickerson',
    'dickey',
    'dickinson',
    'dickson',
    'document',
    'documentary',
    'documentation',
    'documented',
    'documents',
    'douglass',
    'drape',
    'draper',
    'eachelle',
    'embassy',
    'endorsement',
    'entities',
    'entitled',
    'entity',
    'essex',
    'fagan',
    'firecracker',
    'gass',
    'glass',
    'glasses',
    'grape',
    'grapes',
    'grass',
    'hancock',
    'harassment',
    'hass',
    'hassell',
    'heller',
    'helli',
    'hello',
    'hepatitis',
    'heroine',
    'hitchcock',
    'identity',
    'institute',
    'institutes',
    'institution',
    'institutional',
    'institutions',
    'isahella',
    'janus',
    'japan',
    'japanese',
    'jasso',
    'kass',
    'kassandra',
    'kassey',
    'kassi',
    'kassia',
    'kassie',
    'kikelia',
    'laetitia',
    'lassiter',
    'latitude',
    'letitia',
    'loutitia',
    'marchelle',
    'marcum',
    'martita',
    'mass',
    'massachusetts',
    'massage',
    'massey',
    'massie',
    'massive',
    'matsuko',
    'mccracken',
    'mcmanus',
    'mechelle',
    'methane',
    'method',
    'methodist',
    'methodology',
    'methods',
    'michell',
    'michelle',
    'middlesex',
    'mitchell',
    'natassia',
    'nemeth',
    'niggle',
    'niggling',
    'othella',
    'othello',
    'partition',
    'pass',
    'passage',
    'passed',
    'passenger',
    'passengers',
    'passes',
    'passing',
    'passion',
    'passive',
    'passmore',
    'passport',
    'password',
    'passwords',
    'peacock',
    'petit',
    'petite',
    'petition',
    'pettit',
    'practitioner',
    'practitioners',
    'prickle',
    'prometheus',
    'pushkin',
    'quantitative',
    'quantities',
    'quantity',
    'raccoon',
    'rachelle',
    'rayshell',
    'reddick',
    'retardant',
    'riddick',
    'rochell',
    'rochella',
    'rochelle',
    'roshelle',
    'sasser',
    'schell',
    'scrap',
    'scrape',
    'scraper',
    'scunthorpe',
    'seaweed',
    'sexton',
    'shell',
    'shelley',
    'shelli',
    'shellie',
    'shells',
    'shelly',
    'shiitake',
    'shitara',
    'shoe',
    'shoemaker',
    'shoes',
    'skill',
    'skilled',
    'skillful',
    'skills',
    'slocum',
    'snigger',
    'something',
    'spice',
    'spicer',
    'spicy',
    'stitt',
    'substitute',
    'sucker',
    'sukey',
    'suki',
    'sunglasses',
    'suspicion',
    'suspicious',
    'sussex',
    'swank',
    'swanky',
    'tahoe',
    'therapeutic',
    'therapist',
    'titanium',
    'titans',
    'title',
    'titled',
    'titles',
    'titus',
    'tweed',
    'tycoon',
    'unisex',
    'untitled',
    'uranus',
    'vacuum',
    'vagabond',
    'vandyke',
    'wasson',
    'woodcock',
    'wrapped',
    'wrapping',
    'yocum',
    'assassin',
    'titan',
    'titanic',
    'altitude',
    'harass',
    'lass',
    'lassie',
    'lasso',
    'sassy',
    'molasses',
    'cumin',
    'echoes',
    'trapeze',
    'cockatoo',
    'cockney',
    'bongo',
    'prickly',
    'shitake',
    'circumstance',
    'embarrass',
    'domeniga',
    'zuniga',
    'jernigan',
    'flanigan',
    'yazzie',
    'mazza',
    'piazza',
    'fuqua',
    'kuntz',
    'jazz',
    'jazzy',
    'jazzed',
    'jazzman',
    'jazzer',
    'seeks',
    'pizzazz',
    'razz',
    'razzle',
    'razzmatazz',
    'frazzle',
    'dazzle',
    'dazzled',
    'dazzling',
    'bedazzle',
    'bedazzled',
    'snazzy',
    'mazzone',
    'lazzaro',
    'nigam',
    'tsunigami',
    'monika',
    'veronika',
    'danika',
    'annika',
    'anika',
    'nika',
    'nikita',
    'nikki',
    'jessika',
    'dominika',
    'angelika',
    'nickerson',
    'nickers',
    'knickers',
    'nikaniki',
    'snicker',
    'snickers',
    'snickered',
    'snickering'
  ]::text[];
  staff text[] := array[
    'admin',
    'nova',
    'moderator',
    'official',
    'support',
    'mod'
  ]::text[];
  configured text := null;
  candidate text;
  collapsed text;
  staff_name text;
  term text;
  pattern text;
  part text;
  stem text;
  norm text;
  core text;
  extra text;
  allow_starts integer[];
  allow_ends integer[];
  allow_keys integer[];
  block_starts integer[];
  block_ends integer[];
  block_keys integer[];
  span_key integer;
  tight_allow_starts integer[];
  tight_allow_ends integer[];
  tight_block_starts integer[];
  tight_block_ends integer[];
  valid_starts integer[];
  valid_ends integer[];
  span_start integer;
  span_end integer;
  covered boolean;
  keep_span boolean;
  blocked_ok boolean;
  allow_ok boolean;
  i integer;
  j integer;
begin
  if raw_name is null or btrim(raw_name) = '' then
    return true;
  end if;

  begin
    configured := current_setting('nova.username_staff_names', true);
  exception
    when others then
      configured := null;
  end;
  if configured is not null then
    staff := array(
      select lower(btrim(part))
      from unnest(string_to_array(configured, ',')) as part
      where btrim(part) <> ''
    );
  end if;

  for part in select public.username_filter_staff_parts(raw_name) loop
    if part = any(staff) then
      return false;
    end if;
    stem := rtrim(part, 's');
    if stem <> '' and stem <> part and stem = any(staff) then
      return false;
    end if;
  end loop;

  core := public.username_filter_staff_core(raw_name);
  foreach staff_name in array staff loop
    if core = staff_name then
      return false;
    end if;
    extra := substr(core, char_length(staff_name) + 1);
    if left(core, char_length(staff_name)) = staff_name
       and extra <> ''
       and translate(extra, right(staff_name, 1), '') = '' then
      return false;
    end if;
  end loop;

  for candidate in select public.username_filter_candidates(raw_name) loop
    candidate := public.username_filter_boundary(candidate, blocked);
    if candidate = any(allow_list) and candidate = any(blocked) then
      continue;
    end if;
    collapsed := public.username_filter_collapse(candidate);
    foreach staff_name in array staff loop
      if char_length(staff_name) >= 4 and collapsed = public.username_filter_collapse(
        public.username_filter_ck(public.username_filter_ph(public.username_filter_letters(staff_name)))
      ) then
        return false;
      end if;
    end loop;

    allow_starts := array[]::integer[];
    allow_ends := array[]::integer[];
    allow_keys := array[]::integer[];
    block_starts := array[]::integer[];
    block_ends := array[]::integer[];
    block_keys := array[]::integer[];
    span_key := 0;
    foreach term in array allow_list loop
      if term = any(blocked) then
        continue;
      end if;
      pattern := public.username_filter_pattern(term, term = 'nikaniki');
      if pattern <> '' then
        span_key := span_key + 1;
        for span_start, span_end in
          select start_at, end_at from public.username_filter_spans(candidate, pattern)
        loop
          allow_starts := array_append(allow_starts, span_start);
          allow_ends := array_append(allow_ends, span_end);
          allow_keys := array_append(allow_keys, span_key);
        end loop;
      end if;
      pattern := public.username_filter_pattern_ck(term, term = 'nikaniki');
      if pattern <> '' then
        span_key := span_key + 1;
        for span_start, span_end in
          select start_at, end_at from public.username_filter_spans(candidate, pattern)
        loop
          allow_starts := array_append(allow_starts, span_start);
          allow_ends := array_append(allow_ends, span_end);
          allow_keys := array_append(allow_keys, span_key);
        end loop;
      end if;
    end loop;

    foreach term in array blocked loop
      pattern := public.username_filter_pattern(term);
      if pattern <> '' then
        span_key := span_key + 1;
        for span_start, span_end in
          select start_at, end_at from public.username_filter_spans(candidate, pattern)
        loop
          block_starts := array_append(block_starts, span_start);
          block_ends := array_append(block_ends, span_end);
          block_keys := array_append(block_keys, span_key);
        end loop;
      end if;
      pattern := public.username_filter_pattern_ck(term);
      if pattern <> '' then
        span_key := span_key + 1;
        for span_start, span_end in
          select start_at, end_at from public.username_filter_spans(candidate, pattern)
        loop
          block_starts := array_append(block_starts, span_start);
          block_ends := array_append(block_ends, span_end);
          block_keys := array_append(block_keys, span_key);
        end loop;
      end if;
    end loop;

    if coalesce(array_length(block_starts, 1), 0) = 0 then
      continue;
    end if;

    tight_allow_starts := array[]::integer[];
    tight_allow_ends := array[]::integer[];
    for i in 1..coalesce(array_length(allow_starts, 1), 0) loop
      keep_span := true;
      for j in 1..coalesce(array_length(allow_starts, 1), 0) loop
        if i <> j
           and allow_keys[i] = allow_keys[j]
           and allow_starts[i] <= allow_starts[j]
           and allow_ends[j] <= allow_ends[i]
           and (allow_starts[i] <> allow_starts[j] or allow_ends[i] <> allow_ends[j]) then
          keep_span := false;
          exit;
        end if;
      end loop;
      if keep_span then
        tight_allow_starts := array_append(tight_allow_starts, allow_starts[i]);
        tight_allow_ends := array_append(tight_allow_ends, allow_ends[i]);
      end if;
    end loop;

    tight_block_starts := array[]::integer[];
    tight_block_ends := array[]::integer[];
    for i in 1..coalesce(array_length(block_starts, 1), 0) loop
      keep_span := true;
      for j in 1..coalesce(array_length(block_starts, 1), 0) loop
        if i <> j
           and block_keys[i] = block_keys[j]
           and block_starts[i] <= block_starts[j]
           and block_ends[j] <= block_ends[i]
           and (block_starts[i] <> block_starts[j] or block_ends[i] <> block_ends[j]) then
          keep_span := false;
          exit;
        end if;
      end loop;
      if keep_span then
        tight_block_starts := array_append(tight_block_starts, block_starts[i]);
        tight_block_ends := array_append(tight_block_ends, block_ends[i]);
      end if;
    end loop;

    valid_starts := array[]::integer[];
    valid_ends := array[]::integer[];
    for i in 1..coalesce(array_length(tight_allow_starts, 1), 0) loop
      blocked_ok := true;
      for j in 1..coalesce(array_length(tight_block_starts, 1), 0) loop
        if tight_allow_starts[i] < tight_block_ends[j]
           and tight_block_starts[j] < tight_allow_ends[i]
           and not (
             tight_allow_starts[i] <= tight_block_starts[j]
             and tight_block_ends[j] <= tight_allow_ends[i]
           ) then
          blocked_ok := false;
          exit;
        end if;
      end loop;
      allow_ok := true;
      for j in 1..coalesce(array_length(tight_allow_starts, 1), 0) loop
        if i <> j
           and tight_allow_starts[i] < tight_allow_ends[j]
           and tight_allow_starts[j] < tight_allow_ends[i]
           and not (
             tight_allow_starts[i] <= tight_allow_starts[j]
             and tight_allow_ends[j] <= tight_allow_ends[i]
           )
           and not (
             tight_allow_starts[j] <= tight_allow_starts[i]
             and tight_allow_ends[i] <= tight_allow_ends[j]
           ) then
          allow_ok := false;
          exit;
        end if;
      end loop;
      if blocked_ok and allow_ok then
        valid_starts := array_append(valid_starts, tight_allow_starts[i]);
        valid_ends := array_append(valid_ends, tight_allow_ends[i]);
      end if;
    end loop;

    for j in 1..coalesce(array_length(tight_block_starts, 1), 0) loop
      covered := false;
      for i in 1..coalesce(array_length(valid_starts, 1), 0) loop
        if valid_starts[i] <= tight_block_starts[j]
           and tight_block_ends[j] <= valid_ends[i] then
          covered := true;
          exit;
        end if;
      end loop;
      if not covered then
        return false;
      end if;
    end loop;
  end loop;

  return true;
end;
$fn$;

create or replace function public.enforce_username_filter()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  new_row jsonb := to_jsonb(new);
  old_row jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  key text;
  value text;
begin
  foreach key in array array['username', 'display_name'] loop
    value := new_row ->> key;
    if value is null or btrim(value) = '' then
      continue;
    end if;
    if tg_op = 'UPDATE' and value is not distinct from (old_row ->> key) then
      continue;
    end if;
    if not public.username_is_allowed(value) then
      raise exception 'That name isn''t allowed. Please pick a different one.'
        using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$fn$;

comment on function public.username_is_allowed(text) is
  'True when a public username or display name passes the shared strict filter.';

do $fn$
begin
  if to_regclass('public.profiles') is not null then
    drop trigger if exists enforce_username_filter_profiles on public.profiles;
    create trigger enforce_username_filter_profiles
      before insert or update on public.profiles
      for each row
      execute function public.enforce_username_filter();
  end if;

  if to_regclass('public.coins_leaderboard') is not null then
    drop trigger if exists enforce_username_filter_leaderboard on public.coins_leaderboard;
    create trigger enforce_username_filter_leaderboard
      before insert or update on public.coins_leaderboard
      for each row
      execute function public.enforce_username_filter();
  end if;
end
$fn$;

commit;
