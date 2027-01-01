import "dart:async";
import "dart:convert";
import "package:flutter/material.dart";
import "package:flutter/services.dart";
import "package:file_picker/file_picker.dart";
import "package:image_picker/image_picker.dart";
import "package:geolocator/geolocator.dart";

import "../app_theme.dart";
import "../services/api_client.dart";
import "../widgets/common.dart";
import "location_picker_enhanced_screen.dart";

/// Enhanced Add Doctor screen with all new fields:
/// - Registration Number
/// - Hospital Address
/// - Email
/// - Bank Details (4 fields)
/// - Document Upload (PDF/Images/Camera)
/// - Location Picker (with map)
/// - UIN ID auto-generation on backend
/// - Pending approval status
class AddDoctorEnhancedScreen extends StatefulWidget {
  const AddDoctorEnhancedScreen({super.key});

  @override
  State<AddDoctorEnhancedScreen> createState() => _AddDoctorEnhancedScreenState();
}

class _AddDoctorEnhancedScreenState extends State<AddDoctorEnhancedScreen> {
  final _formKey = GlobalKey<FormState>();
  final _values = <String, dynamic>{};
  final _bankDetails = <String, String>{};
  final _documents = <Map<String, dynamic>>[];

  Map<String, List<String>> _masters = {};
  List<String> _filteredDistricts = [];
  List<String> _filteredTalukas = [];
  List<String> _filteredVillages = [];
  Position? _selectedLocation;
  bool _saving = false;
  bool _loadingLocation = false;

  /// Text fields that registration lookup can fill in; still freely editable.
  final _controllers = <String, TextEditingController>{};
  bool _checkingReg = false;
  /// Every degree the doctor holds; saved as "MBBS, DDV".
  List<String> _qualifications = [];
  /// Result line under "Check": (message, isSuccess).
  (String, bool)? _regStatus;
  /// Name and number the register Check filled in. The doctor is saved as
  /// verified (green tick for the admin) only if both are unchanged.
  String? _verifiedName;
  String? _verifiedReg;

  bool get _isRegisterVerified {
    final name = _verifiedName, reg = _verifiedReg;
    if (name == null || reg == null) return false;
    return _controller("name").text.trim().toUpperCase() == name &&
        _controller("registrationNumber").text.trim().toUpperCase() == reg;
  }

  TextEditingController _controller(String key) =>
      _controllers.putIfAbsent(key, () => TextEditingController(text: (_values[key] as String?) ?? ""));

  @override
  void dispose() {
    _mobileDebounce?.cancel();
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _loadMasters();
  }

  Future<void> _loadMasters() async {
    try {
      // The Labs endpoints return a list of names. Older deployments returned
      // `{ name: ... }` rows, so accept both formats while apps are upgraded.
      final qualResp = await ApiClient.instance.get("/doctor-qualifications");
      final specResp = await ApiClient.instance.get("/doctor-specialities");

      final quals = _names(qualResp["qualifications"]);
      final specs = _names(specResp["specialities"]);

      // Load all districts for Maharashtra
      final districtsResp = await ApiClient.instance.get("/masters/locations?type=district&parent=Maharashtra");
      final districtsList = (districtsResp["options"] as List? ?? [])
          .map((opt) => opt["name"] as String)
          .toList();

      if (!mounted) return;
      setState(() {
        _masters = {
          "qualification": quals,
          "doctor-speciality": specs,
          "doctor-category": const ["Important", "Super Important", "A"],
        };
        _filteredDistricts = districtsList;
        // Set default state to Maharashtra
        _values["state"] = "Maharashtra";
      });
    } catch (e) {
      print("Error loading masters: $e");
    }
  }

  Future<void> _onDistrictChanged(String? district) async {
    if (district == null || district.isEmpty) {
      setState(() {
        _values["district"] = "";
        _values["taluka"] = "";
        _values["village"] = "";
        _filteredTalukas = [];
        _filteredVillages = [];
      });
      return;
    }

    setState(() {
      _values["district"] = district;
      _values["taluka"] = "";
      _values["village"] = "";
      _filteredVillages = [];
    });

    try {
      final resp = await ApiClient.instance.get("/masters/locations?type=taluka&parent=${Uri.encodeComponent(district)}");
      final talukasList = (resp["options"] as List? ?? [])
          .map((opt) => opt["name"] as String)
          .toList();

      if (mounted) {
        setState(() {
          _filteredTalukas = talukasList;
        });
      }
    } catch (e) {
      print("Error loading talukas: $e");
    }
  }

  Future<void> _onTalukaChanged(String? taluka) async {
    if (taluka == null || taluka.isEmpty) {
      setState(() {
        _values["taluka"] = "";
        _values["village"] = "";
        _filteredVillages = [];
      });
      return;
    }

    setState(() {
      _values["taluka"] = taluka;
      _values["village"] = "";
    });

    try {
      final resp = await ApiClient.instance.get("/masters/locations?type=village&parent=${Uri.encodeComponent(taluka)}");
      final villagesList = (resp["options"] as List? ?? [])
          .map((opt) => opt["name"] as String)
          .toList();

      if (mounted) {
        setState(() {
          _filteredVillages = villagesList;
        });
      }
    } catch (e) {
      print("Error loading villages: $e");
    }
  }

  List<String> _names(Object? response) => (response as List? ?? const [])
      .map((item) => item is Map ? item["name"] : item)
      .whereType<String>()
      .map((name) => name.trim())
      .where((name) => name.isNotEmpty)
      .toList();

  Widget _text(String key, String label, {bool required = false, TextInputType? keyboard, int lines = 1, bool doctorName = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        controller: _controller(key),
        decoration: InputDecoration(labelText: required ? "$label *" : label),
        keyboardType: doctorName ? TextInputType.name : keyboard,
        maxLines: lines,
        // Everything in capital letters, except e-mail addresses.
        textCapitalization: keyboard == TextInputType.emailAddress
            ? TextCapitalization.none
            : TextCapitalization.characters,
        inputFormatters: doctorName
            ? [DoctorNameFormatter()]
            : keyboard == TextInputType.emailAddress ? null : const [UpperCaseFormatter()],
        onChanged: (v) => _values[key] = v.trim(),
        validator: required ? (v) => (v ?? "").trim().isEmpty ? "$label is required" : null : null,
      ),
    );
  }

  // ------------------------------------------------- mobile number (unique)

  /// Set when the typed number belongs to a doctor already in the system
  /// (added by any employee or the admin).
  String? _mobileTaken;
  /// The number [_mobileTaken] was checked for.
  String? _mobileChecked;
  bool _checkingMobile = false;
  Timer? _mobileDebounce;

  static String _mobileDigits(String v) => v.replaceAll(RegExp(r"\D"), "");

  /// Asks the server whether any doctor already has [number]. Returns the
  /// error to show, or null when the number is free (or could not be
  /// checked: the server checks again when saving).
  Future<String?> _checkMobile(String number) async {
    if (_mobileChecked == number) return _mobileTaken;
    setState(() => _checkingMobile = true);
    try {
      final data = await ApiClient.instance.get("/doctors/check-mobile", query: {"number": number});
      final taken = data["exists"] == true ? str(data["error"]) : null;
      if (mounted && _mobileDigits(_controller("contactNo").text) == number) {
        setState(() {
          _mobileTaken = taken;
          _mobileChecked = number;
        });
      }
      return taken;
    } catch (_) {
      return null;
    } finally {
      if (mounted) setState(() => _checkingMobile = false);
    }
  }

  Widget _mobileField() {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        controller: _controller("contactNo"),
        decoration: InputDecoration(
          labelText: "Mobile Number *",
          counterText: "",
          errorText: _mobileTaken,
          errorMaxLines: 3,
          suffixIcon: _checkingMobile
              ? const Padding(
                  padding: EdgeInsets.all(14),
                  child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                )
              : _mobileChecked != null && _mobileTaken == null
                  ? const Icon(Icons.check_circle, color: Colors.green)
                  : null,
        ),
        keyboardType: TextInputType.phone,
        maxLength: 10,
        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
        onChanged: (v) {
          final digits = _mobileDigits(v);
          _values["contactNo"] = digits;
          _mobileDebounce?.cancel();
          setState(() {
            _mobileTaken = null;
            _mobileChecked = null;
          });
          if (digits.length == 10) {
            _mobileDebounce = Timer(const Duration(milliseconds: 400), () => _checkMobile(digits));
          }
        },
        validator: (v) {
          final digits = _mobileDigits(v ?? "");
          if (digits.isEmpty) return "Mobile Number is required";
          if (digits.length != 10) return "Enter a 10-digit mobile number";
          return _mobileTaken;
        },
      ),
    );
  }

  Widget _bankText(String key, String label, {bool required = false, TextInputType? keyboard}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        decoration: InputDecoration(labelText: required ? "$label *" : label),
        keyboardType: keyboard,
        textCapitalization: TextCapitalization.characters,
        inputFormatters: const [UpperCaseFormatter()],
        onChanged: (v) => _bankDetails[key] = v.trim(),
        validator: required ? (v) => (v ?? "").trim().isEmpty ? "$label is required" : null : null,
      ),
    );
  }

  Widget _pick(String key, String label, String master, {List<String> fallback = const [], Function(String?)? onChanged}) {
    final options = _masters[master]?.isNotEmpty == true ? _masters[master]! : fallback;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PickerField(
        label: label,
        value: _values[key],
        options: options,
        onChanged: (v) {
          setState(() => _values[key] = v);
          onChanged?.call(v);
        },
      ),
    );
  }

  Widget _locationPick(String key, String label, List<String> options, {Function(String?)? onChanged}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PickerField(
        label: label,
        value: _values[key],
        options: options,
        onChanged: (v) {
          setState(() => _values[key] = v);
          onChanged?.call(v);
        },
      ),
    );
  }

  // ------------------------------------------------------------ NMC lookup

  /// Look the registration number up in the medical register (via our API)
  /// and fill in what it knows. Everything filled stays editable.
  /// Which register the number belongs to. Councils reuse numbers (an MBBS
  /// and a BHMS doctor can both be "56653"), so the employee must say which
  /// kind of doctor this is before checking — only that register is searched.
  static const _registerTypes = <String, String>{
    "allopathy": "MBBS / MD / MS (Allopathy)",
    "ayush": "BAMS / BUMS (Ayurveda / Unani)",
    "homoeopathy": "BHMS (Homoeopathy)",
    "dental": "BDS / MDS (Dental)",
  };
  String? _regType;

  Future<void> _checkRegistration() async {
    final regNo = _controller("registrationNumber").text.trim();
    final type = _regType;
    if (type == null) {
      setState(() => _regStatus = ("Select the doctor's degree type first.", false));
      return;
    }
    if (regNo.isEmpty) {
      setState(() => _regStatus = ("Enter the registration number first.", false));
      return;
    }
    if (type == "dental") {
      setState(() => _regStatus = (
        "The dental council has no online register to check. Please fill in the details manually.",
        false,
      ));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _checkingReg = true;
      _regStatus = null;
    });
    try {
      List<Json> results;
      Map? existing;
      String notFound;
      switch (type) {
        case "ayush":
          final found = await _checkMcim(regNo);
          if (!mounted) return;
          results = found == null ? const [] : [found.$1];
          existing = found?.$2;
          notFound = "No Ayurveda / Unani (BAMS / BUMS) doctor found with this number in the MCIM register.";
        case "homoeopathy":
          final data = await ApiClient.instance.get("/doctors/lookup/homoeopathy", query: {"regNo": regNo});
          results = _resultList(data);
          existing = data["existing"] as Map?;
          notFound = "No homoeopathy (BHMS) doctor found with this number in the Maharashtra Council of Homoeopathy list.";
        default:
          final data = await ApiClient.instance.get("/doctors/lookup", query: {"regNo": regNo});
          results = _resultList(data);
          existing = data["existing"] as Map?;
          notFound = "No allopathy (MBBS / MD / MS) doctor found with this number in the NMC / MMC registers.";
      }
      if (!mounted) return;

      if (existing != null) {
        await _warnExisting(existing.cast<String, dynamic>());
        if (!mounted) return;
      }
      if (results.isEmpty) {
        setState(() => _regStatus = ("$notFound Check the number and degree type, or fill in the details manually.", false));
        return;
      }
      final picked = results.length == 1 ? results.first : await _pickRegisterEntry(results);
      if (picked == null || !mounted) return;
      _applyRegisterEntry(picked);
    } on ApiException catch (e) {
      if (mounted) setState(() => _regStatus = (e.message, false));
    } catch (_) {
      if (mounted) setState(() => _regStatus = ("Could not check right now. Please fill in the details manually.", false));
    } finally {
      if (mounted) setState(() => _checkingReg = false);
    }
  }

  /// Maharashtra Council of Indian Medicine (BAMS / BUMS). The council's page
  /// asks a small sum before each search; the employee answers it here.
  /// Returns the doctor (and a matching doctor already in the directory),
  /// or null when not found / cancelled.
  Future<(Json, Map?)?> _checkMcim(String regNo) async {
    for (var attempt = 0; attempt < 3; attempt++) {
      Json start;
      try {
        start = await ApiClient.instance.post("/doctors/lookup/mcim", {});
      } on ApiException catch (e) {
        if (mounted) showError(context, e.message);
        return null;
      }
      if (!mounted) return null;
      final answer = await _askMcimQuestion(str(start["question"]), wrongBefore: attempt > 0);
      if (answer == null || !mounted) return null;
      try {
        final data = await ApiClient.instance.post("/doctors/lookup/mcim", {
          "state": start["state"],
          "regNo": regNo,
          "answer": answer,
        });
        final results = _resultList(data);
        if (results.isEmpty || !mounted) return null;
        final picked = results.length == 1 ? results.first : await _pickRegisterEntry(results);
        return picked == null ? null : (picked, data["existing"] as Map?);
      } on ApiException catch (e) {
        // Wrong answer: ask a fresh question. Anything else: give up.
        if (e.message.contains("answer was not accepted")) continue;
        if (!e.message.startsWith("No Ayurveda") && mounted) showError(context, e.message);
        return null;
      }
    }
    return null;
  }

  List<Json> _resultList(Json data) =>
      ((data["results"] as List?) ?? const []).whereType<Map>().map((m) => m.cast<String, dynamic>()).toList();

  Future<String?> _askMcimQuestion(String question, {bool wrongBefore = false}) {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.spa_outlined, color: AppTheme.emerald),
        title: const Text("Check Ayurveda / Unani register"),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "${wrongBefore ? "That answer was not accepted. " : ""}"
              "To search the MCIM register (BAMS / BUMS), answer this question:",
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Text("$question =", style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: controller,
                    autofocus: true,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(hintText: "Answer"),
                    onSubmitted: (v) => Navigator.pop(context, v.trim()),
                  ),
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("Skip")),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text("Search"),
          ),
        ],
      ),
    ).whenComplete(() => Future.delayed(const Duration(milliseconds: 500), controller.dispose));
  }

  Future<void> _warnExisting(Json existing) {
    final pending = str(existing["approvalStatus"]) == "pending";
    return showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.info_outline_rounded, color: AppTheme.amber),
        title: const Text("Doctor already added"),
        content: Text(
          "${str(existing["name"])} with this registration number is already in the directory"
          "${str(existing["uinId"]).isEmpty ? "" : " (UIN ${existing["uinId"]})"}"
          "${pending ? " and is waiting for approval" : ""}.",
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("OK")),
        ],
      ),
    );
  }

  /// The same number registered with more than one state council.
  Future<Json?> _pickRegisterEntry(List<Json> results) {
    return showModalBottomSheet<Json>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Text("Choose the doctor", style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
            ),
            for (final r in results)
              ListTile(
                leading: const Icon(Icons.badge_outlined, color: AppTheme.indigo),
                title: Text(str(r["name"])),
                subtitle: Text([str(r["council"]), str(r["qualification"])].where((x) => x.isNotEmpty).join(" · ")),
                onTap: () => Navigator.pop(context, r),
              ),
          ],
        ),
      ),
    );
  }

  void _setText(String key, String value) {
    if (value.isEmpty) return;
    _controller(key).text = value;
    _values[key] = value;
  }

  void _applyRegisterEntry(Json entry) {
    final filled = <String>[];

    final name = str(entry["name"])
        .toUpperCase()
        .replaceAll(RegExp(r"[^A-Z ]"), " ")
        .replaceAll(RegExp(r"^(DR|DOCTOR)\s+"), "")
        .replaceAll(RegExp(r" {2,}"), " ")
        .trim();
    if (name.isNotEmpty) {
      _setText("name", name);
      filled.add("name");
    }
    final reg = str(entry["registrationNumber"]).toUpperCase();
    if (reg.isNotEmpty) _setText("registrationNumber", reg);
    // Remember what the register gave: saved unchanged = verified.
    final checkedReg = _controller("registrationNumber").text.trim().toUpperCase();
    _verifiedName = name.isEmpty ? null : name;
    _verifiedReg = checkedReg.isEmpty ? null : checkedReg;

    final address = str(entry["address"]).toUpperCase();
    if (address.isNotEmpty) {
      _setText("clinicAddress", address);
      filled.add("address");
    }

    // Degrees: primary first, then additional ones (latest last).
    final primary = str(entry["qualification"]);
    final extra = ((entry["additionalQualifications"] as List?) ?? const [])
        .whereType<Map>()
        .map((q) => str(q["qualification"]))
        .where((q) => q.isNotEmpty)
        .toList();
    final degrees = [primary, ...extra].where((q) => q.isNotEmpty).toList();

    final qualifications = _matchQualifications(degrees);
    if (qualifications.isNotEmpty) filled.add("all degrees");
    final speciality = _guessSpeciality(degrees);
    if (speciality != null) filled.add("speciality");

    setState(() {
      if (qualifications.isNotEmpty) _qualifications = qualifications;
      if (speciality != null) _values["speciality"] = speciality;
      final council = str(entry["council"]);
      final date = str(entry["registrationDate"]);
      _regStatus = (
        "Found: ${str(entry["name"])}"
            "${council.isEmpty ? "" : " · $council"}"
            "${date.isEmpty ? "" : " · Reg. $date"}"
            "${str(entry["validUpto"]).isEmpty ? "" : " · Valid till ${entry["validUpto"]}"}"
            "${degrees.isEmpty ? "" : "\nDegrees: ${degrees.join(", ")}"}"
            "\nFilled ${filled.isEmpty ? "nothing" : filled.join(", ")}. Check and edit if needed; fill in the rest yourself."
            "\nSaved with this name unchanged, the admin sees the doctor as verified.",
        true,
      );
    });
    if (entry["removed"] == true && mounted) {
      showError(context, "Note: the register marks this registration as removed.");
    }
  }

  static String _norm(String s) => s.toUpperCase().replaceAll(RegExp(r"[^A-Z0-9]"), "");

  /// Long degree names in the register and the short forms qualification
  /// lists usually use (both normalised: capitals and digits only).
  static const _degreeAliases = <String, List<String>>{
    "DIPDERMVEN": ["DDV", "DVD", "DVL", "DDVL", "DIPLOMAINDERMATOLOGY"],
    "DIPDERMVENLEP": ["DDVL", "DVL", "DDV", "DVD"],
    "DIPCHILDHEALTH": ["DCH"],
    "DIPGYNOBST": ["DGO"],
    "DIPOBSTGYN": ["DGO"],
    "DIPOBSTGYNAE": ["DGO"],
    "DIPGYNAEOBST": ["DGO"],
    "DIPANAESTHESIOLOGY": ["DA"],
    "MDDERMVENLEPROSY": ["MDDVL", "MDDERMATOLOGY", "MDSKINVD"],
    "MDGENERALMEDICINE": ["MDMEDICINE", "MDGENMED"],
    "MSGENERALSURGERY": ["MSSURGERY", "MSGENSURG"],
    "DIPORTHO": ["DORTHO"],
    "DIPANAES": ["DA"],
    "DIPANAESTHESIA": ["DA"],
    "DIPOPHTH": ["DOMS", "DO"],
    "DIPOPHTHALMICMEDSURG": ["DOMS"],
    "DIPPSYCHMED": ["DPM"],
    "DIPTUBDIS": ["TDD"],
    "DIPTUBCHESTDIS": ["TDD"],
    "DIPCLINPATH": ["DCP"],
    "DIPMEDRADIODIAG": ["DMRD"],
    "DIPLARYNGOTOLOGY": ["DLO"],
    "DIPOTORHINOLARYNGOLOGY": ["DLO"],
  };

  /// Every degree, each matched to the qualification list where possible
  /// (exact, then known short forms, then a close match); a degree not in
  /// the list is kept as written so nothing is lost.
  List<String> _matchQualifications(List<String> degrees) {
    final options = _masters["qualification"] ?? const <String>[];
    final byNorm = {for (final o in options) _norm(o): o};
    final out = <String>[];
    for (final degree in degrees) {
      final n = _norm(degree);
      if (n.isEmpty) continue;
      String? match = byNorm[n];
      match ??= (_degreeAliases[n] ?? const <String>[]).map((a) => byNorm[a]).whereType<String>().firstOrNull;
      if (match == null && n.length >= 4) {
        for (final o in options) {
          final on = _norm(o);
          if (on.length >= 4 && (on.startsWith(n) || n.startsWith(on))) {
            match = o;
            break;
          }
        }
      }
      final value = match ?? degree.toUpperCase();
      if (!out.contains(value)) out.add(value);
    }
    return out;
  }

  /// Speciality hints in degree names, most specific first.
  static const _specialityHints = <(String, List<String>)>[
    (r"DERM|DVL|DDV|VENER|LEPRO|SKIN", ["DERMA", "SKIN"]),
    (r"ORTH", ["ORTHO"]),
    (r"PAED|PEDIA|\bDCH\b|CHILD", ["PAED", "PEDIA", "CHILD"]),
    (r"GYN|OBST|\bDGO\b|\bOBG", ["GYN", "OBST", "OBG"]),
    (r"OPHTH|\bDOMS\b|\bEYE", ["OPHTH", "EYE"]),
    (r"\bENT\b|\bDLO\b|OTO", ["ENT", "OTO"]),
    (r"ANAES|ANES|\bDA\b", ["ANAES", "ANES"]),
    (r"PSYCH|\bDPM\b", ["PSYCH"]),
    (r"CARDI", ["CARDIO"]),
    (r"NEURO", ["NEURO"]),
    (r"NEPHRO", ["NEPHRO"]),
    (r"GASTRO", ["GASTRO"]),
    (r"UROLOG|\bMCH\b.*URO", ["URO"]),
    (r"ONCO|CANCER", ["ONCO"]),
    (r"RADIO|\bDMRD\b|\bDMRE\b", ["RADIO"]),
    (r"PATHO|\bDCP\b", ["PATHO"]),
    (r"CHEST|PULMO|\bTDD\b|\bTB\b|RESPIR", ["CHEST", "PULMO"]),
    (r"DIABET|ENDOCRIN", ["DIABET", "ENDOCRIN"]),
    (r"\bBDS\b|\bMDS\b|DENT", ["DENT"]),
    (r"\bBAMS\b|AYUR", ["AYUR", "BAMS"]),
    (r"\bBHMS\b|HOMOEO|HOMEO", ["HOMOEO", "HOMEO", "BHMS"]),
    (r"\bBUMS\b|UNANI", ["UNANI"]),
    (r"SURG|\bMS\b", ["SURG"]),
    (r"\bMD\b|MEDICINE", ["PHYSICIAN", "MEDICINE"]),
    (r"\bMBBS\b", ["GENERAL PRACT", "GP", "FAMILY", "MBBS"]),
  ];

  /// Guess the speciality from the degrees, only ever choosing one that is in
  /// the speciality list. Extra degrees (the specialisation) count first.
  String? _guessSpeciality(List<String> degrees) {
    final options = _masters["doctor-speciality"] ?? const <String>[];
    if (options.isEmpty || degrees.isEmpty) return null;
    // "M.S.(E.N.T.)" → "MS(ENT)", so the word patterns below match.
    final texts = [...degrees.skip(1).toList().reversed, degrees.first]
        .map((d) => d.toUpperCase().replaceAll(".", ""));
    for (final t in texts) {
      for (final (pattern, keywords) in _specialityHints) {
        if (!RegExp(pattern).hasMatch(t)) continue;
        for (final k in keywords) {
          for (final o in options) {
            if (o.toUpperCase().contains(k)) return o;
          }
        }
      }
    }
    return null;
  }

  Widget _registrationField() {
    final status = _regStatus;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Compulsory before Check: decides which council's register is
          // searched, so a number shared by two councils can't fill in the
          // wrong doctor.
          PickerField(
            label: "Degree type (for Check)",
            value: _regType == null ? null : _registerTypes[_regType],
            options: _registerTypes.values.toList(),
            icon: Icons.school_outlined,
            onChanged: (label) => setState(() {
              _regType = _registerTypes.entries.firstWhere((e) => e.value == label).key;
              _regStatus = null;
            }),
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _controller("registrationNumber"),
            decoration: const InputDecoration(
              labelText: "Registration Number",
              helperText: "Choose the degree type, enter the number, then tap Check",
            ),
            textCapitalization: TextCapitalization.characters,
            inputFormatters: const [UpperCaseFormatter()],
            textInputAction: TextInputAction.search,
            onFieldSubmitted: (_) => _checkRegistration(),
            onChanged: (v) => _values["registrationNumber"] = v.trim(),
          ),
          const SizedBox(height: 8),
          FilledButton.tonalIcon(
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, 36),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              visualDensity: VisualDensity.compact,
            ),
            // Disabled until the degree type is chosen.
            onPressed: _checkingReg || _regType == null ? null : _checkRegistration,
            icon: _checkingReg
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.manage_search_rounded, size: 18),
            label: Text(_checkingReg ? "Checking..." : "Check"),
          ),
          if (status != null) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: status.$2 ? AppTheme.emeraldSoft : AppTheme.amberSoft,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: status.$2 ? Colors.green.shade200 : Colors.orange.shade200),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    status.$2 ? Icons.verified_rounded : Icons.info_outline_rounded,
                    size: 18,
                    color: status.$2 ? Colors.green.shade700 : Colors.orange.shade800,
                  ),
                  const SizedBox(width: 8),
                  Expanded(child: Text(status.$1, style: const TextStyle(fontSize: 12))),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _pickLocation() async {
    setState(() => _loadingLocation = true);
    final result = await Navigator.of(context).push<Position>(
      MaterialPageRoute(
        builder: (_) => LocationPickerEnhancedScreen(initialLocation: _selectedLocation),
      ),
    );
    if (!mounted) return;
    if (result != null) {
      setState(() => _selectedLocation = result);
    }
    setState(() => _loadingLocation = false);
  }

  Future<void> _pickDocument() async {
    // Show dialog to choose between Camera or Storage
    final choice = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text("Upload Document"),
        content: const Text("Choose upload source:"),
        actions: [
          TextButton.icon(
            onPressed: () => Navigator.pop(context, "camera"),
            icon: const Icon(Icons.camera_alt),
            label: const Text("Camera"),
          ),
          TextButton.icon(
            onPressed: () => Navigator.pop(context, "storage"),
            icon: const Icon(Icons.folder),
            label: const Text("Storage"),
          ),
        ],
      ),
    );

    if (choice == null) return;

    try {
      if (choice == "camera") {
        // Use camera to capture image
        final picker = ImagePicker();
        final image = await picker.pickImage(
          source: ImageSource.camera,
          maxWidth: 1920,
          maxHeight: 1920,
          imageQuality: 85,
        );

        if (image != null) {
          final bytes = await image.readAsBytes();
          final base64String = base64Encode(bytes);
          setState(() {
            _documents.add({
              'name': image.name,
              'data': base64String,
              'type': image.path.split('.').last,
            });
          });
        }
      } else {
        // Use file picker for storage
        final files = await FilePicker.pickFiles(
          type: FileType.custom,
          allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png'],
        );

        if (files != null && files.isNotEmpty) {
          final file = files.first;
          final bytes = await file.readAsBytes();
          final base64String = base64Encode(bytes);
          setState(() {
            _documents.add({
              'name': file.name,
              'data': base64String,
              'type': file.extension,
            });
          });
        }
      }
    } catch (e) {
      if (mounted) showError(context, "Failed to pick document: $e");
    }
  }

  void _removeDocument(int index) {
    setState(() => _documents.removeAt(index));
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;

    // The same mobile number cannot belong to two doctors.
    final mobile = _mobileDigits(_controller("contactNo").text);
    final taken = await _checkMobile(mobile);
    if (!mounted) return;
    if (taken != null) {
      _formKey.currentState!.validate();
      showError(context, taken);
      return;
    }

    // Validate required dropdowns
    _values["qualification"] = _qualifications.join(", ");
    if (_qualifications.isEmpty) {
      showError(context, "Please select a qualification");
      return;
    }
    if (_values["speciality"] == null || (_values["speciality"] as String).isEmpty) {
      showError(context, "Please select a speciality");
      return;
    }

    setState(() => _saving = true);
    try {
      final payload = {
        ..._values,
        "source": "racer", // Mark as coming from Racer app
        // Name and number exactly as the register Check filled them in.
        "registerVerified": _isRegisterVerified,
        "bankDetails": _bankDetails,
        "documents": _documents.map((d) => d['data']).toList(),
      };

      // Add location if selected
      if (_selectedLocation != null) {
        payload["location"] = {
          "latitude": _selectedLocation!.latitude,
          "longitude": _selectedLocation!.longitude,
        };
      }

      final data = await ApiClient.instance.post("/doctors", payload);

      if (!mounted) return;

      final uinId = data["item"]["uinId"] ?? "N/A";
      showMessage(context, "Doctor added successfully! UIN: $uinId\nPending admin approval.");
      Navigator.of(context).pop(data["item"] as Json);
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 409) {
        // Another doctor got this number meanwhile.
        setState(() {
          _mobileTaken = e.message;
          _mobileChecked = _mobileDigits(_controller("contactNo").text);
        });
      }
      showError(context, e.message);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text("Add Doctor")),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Info banner
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: AppTheme.indigo.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppTheme.indigo.withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  Icon(Icons.info_outline, color: AppTheme.indigo, size: 20),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      "Doctor will be pending approval. UIN ID will be auto-generated.",
                      style: TextStyle(fontSize: 12, color: AppTheme.ink),
                    ),
                  ),
                ],
              ),
            ),

            // Basic Info — registration number first: "Check" fills the rest.
            _registrationField(),
            _text("name", "Doctor Name", required: true, doctorName: true),
            _mobileField(),
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: MultiPickerField(
                label: "Qualification (all degrees) *",
                values: _qualifications,
                // Degrees from the register that are not in the list stay
                // selectable, so they can be kept or removed like the others.
                options: {...?_masters["qualification"], ..._qualifications}.toList(),
                onChanged: (v) => setState(() => _qualifications = v),
              ),
            ),
            _pick("speciality", "Speciality", "doctor-speciality"),
            _pick("category", "Category", "doctor-category", fallback: const ["Important", "Super Important", "A"]),
            _pick("gender", "Gender", "", fallback: const ["Male", "Female", "Other"]),

            const SizedBox(height: 8),
            const Divider(),
            const SizedBox(height: 8),

            // Hospital Info
            Text("Hospital Information", style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            _text("hospitalName", "Hospital Name", required: true),
            _text("hospitalAddress", "Hospital Address", lines: 2),
            _text("email", "Email", keyboard: TextInputType.emailAddress),

            const SizedBox(height: 8),
            const Divider(),
            const SizedBox(height: 8),

            // Address Information
            Text("Address Information", style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            _pick("state", "State", "", fallback: const ["Maharashtra"]),
            _locationPick("district", "District", _filteredDistricts, onChanged: _onDistrictChanged),
            _locationPick("taluka", "Taluka", _filteredTalukas, onChanged: _onTalukaChanged),
            _locationPick("village", "Village", _filteredVillages, onChanged: (v) => setState(() => _values["village"] = v)),
            _text("pincode", "Pincode", keyboard: TextInputType.number),
            _text("clinicAddress", "Clinic Address", lines: 2),

            const SizedBox(height: 8),
            const Divider(),
            const SizedBox(height: 8),

            // Bank Details
            Text("Bank Details", style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            _bankText("bankName", "Bank Name (Optional)", required: false),
            _bankText("accountNumber", "Account Number (Optional)", required: false, keyboard: TextInputType.number),
            _bankText("ifscCode", "IFSC Code (Optional)", required: false),
            _bankText("branchName", "Branch Name (Optional)", required: false),

            const SizedBox(height: 8),
            const Divider(),
            const SizedBox(height: 8),

            // Location
            Text("Location", style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),

            if (_selectedLocation != null)
              Container(
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: AppTheme.emeraldSoft,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.green.shade200),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.location_on, color: Colors.green, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        "Lat: ${_selectedLocation!.latitude.toStringAsFixed(6)}\nLng: ${_selectedLocation!.longitude.toStringAsFixed(6)}",
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, size: 18),
                      onPressed: () => setState(() => _selectedLocation = null),
                    ),
                  ],
                ),
              ),

            OutlinedButton.icon(
              onPressed: _loadingLocation ? null : _pickLocation,
              icon: _loadingLocation
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.location_on_outlined),
              label: const Text("Pick up location"),
            ),

            const SizedBox(height: 8),
            const Divider(),
            const SizedBox(height: 8),

            // Documents
            Text("Documents", style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),

            OutlinedButton.icon(
              onPressed: _pickDocument,
              icon: const Icon(Icons.upload_file),
              label: const Text("Upload Document (PDF/Image)"),
            ),

            if (_documents.isNotEmpty) ...[
              const SizedBox(height: 12),
              ..._documents.asMap().entries.map((entry) {
                final index = entry.key;
                final doc = entry.value;
                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: const Icon(Icons.insert_drive_file, color: AppTheme.indigo),
                    title: Text(doc['name'], style: const TextStyle(fontSize: 14)),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete, color: Colors.red),
                      onPressed: () => _removeDocument(index),
                    ),
                  ),
                );
              }).toList(),
            ],

            const SizedBox(height: 24),
            BusyButton(label: "Save Doctor", busy: _saving, onPressed: _save),
            const SizedBox(height: 8),
            Text(
              "Note: Doctor will be sent for admin approval",
              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
