import "package:flutter/material.dart";
import "../app_theme.dart";
import "../services/api_client.dart";
import "../widgets/common.dart";

/// Plan Visit Screen
/// User selects a doctor OR a chemist / hospital, the date and transport mode
class VisitPlanScreen extends StatefulWidget {
  const VisitPlanScreen({super.key});

  @override
  State<VisitPlanScreen> createState() => _VisitPlanScreenState();
}

class _VisitPlanScreenState extends State<VisitPlanScreen> {
  final _formKey = GlobalKey<FormState>();
  List<dynamic> _doctors = [];
  /// Doctors chosen for this plan: several can be planned at once.
  final Set<String> _selectedDoctorIds = {};
  /// Doctors who already have a visit on [_selectedDate] (by id, and by
  /// lower-case name for older visits): a doctor is visited once a day.
  Set<String> _takenIds = const {};
  Set<String> _takenNames = const {};
  bool _loadingTaken = false;
  List<dynamic> _firms = [];
  String? _selectedFirmId;
  String? _selectedFirmName;
  DateTime _selectedDate = DateTime.now();
  String _transportMode = "Bike";
  bool _loading = true;
  bool _saving = false;

  // ------------------------------------------------------------ taluka filter

  static const _allTalukas = "All talukas";
  /// Every taluka the admin added under Set Village (location masters).
  List<String> _talukas = const [];
  String _taluka = _allTalukas;
  /// Villages of the chosen taluka (upper case), for doctors whose address
  /// names only the village.
  Set<String> _talukaVillages = const {};
  bool _loadingVillages = false;

  static String _clean(Object? v) => (v ?? "").toString().trim();
  static String _key(Object? v) => _clean(v).toUpperCase();

  /// Where a doctor / firm is, for its label: village, else city, else taluka.
  static String _placeOf(dynamic item) {
    for (final key in ["village", "city", "taluka"]) {
      final v = _clean(item[key]);
      if (v.isNotEmpty) return v;
    }
    return "";
  }

  /// In the chosen taluka: the address's taluka is it, or its village / city
  /// is the taluka itself or one of the taluka's villages.
  bool _inTaluka(dynamic item) {
    if (_taluka == _allTalukas) return true;
    final taluka = _taluka.toUpperCase();
    if (_key(item["taluka"]) == taluka) return true;
    // A doctor filed under another taluka is not this taluka's, even if a
    // village of the same name exists here.
    if (_key(item["taluka"]).isNotEmpty) return false;
    for (final field in ["village", "city"]) {
      final place = _key(item[field]);
      if (place.isNotEmpty && (place == taluka || _talukaVillages.contains(place))) return true;
    }
    return false;
  }

  List<dynamic> get _shownDoctors => _doctors.where(_inTaluka).toList();
  List<dynamic> get _shownFirms => _firms.where(_inTaluka).toList();

  /// Picker label → id. Labels carry hospital / type and place so the search
  /// finds them, and two people with the same name stay apart.
  static Map<String, String> _labels(List<dynamic> items, List<String> Function(dynamic) details) {
    final out = <String, String>{};
    for (final item in items) {
      final id = _clean(item["_id"]);
      if (id.isEmpty) continue;
      final extra = details(item).where((s) => s.isNotEmpty).join(" · ");
      final base = extra.isEmpty ? _clean(item["name"]) : "${_clean(item["name"])} — $extra";
      var label = base;
      for (var n = 2; out.containsKey(label); n++) {
        label = "$base ($n)";
      }
      out[label] = id;
    }
    return out;
  }

  Map<String, String> get _doctorLabels =>
      _labels(_shownDoctors, (d) => [_clean(d["hospitalName"]), _placeOf(d)]);

  Map<String, String> get _firmLabels =>
      _labels(_shownFirms, (f) => [_clean(f["firmType"]), _placeOf(f)]);

  static String? _labelFor(Map<String, String> labels, String? id) {
    if (id == null) return null;
    for (final e in labels.entries) {
      if (e.value == id) return e.key;
    }
    return null;
  }

  Future<void> _onTalukaChanged(String taluka) async {
    setState(() {
      _taluka = taluka;
      _talukaVillages = const {};
      _loadingVillages = taluka != _allTalukas;
    });
    if (taluka != _allTalukas) {
      try {
        final data = await ApiClient.instance.get("/masters/locations", query: {"type": "village", "parent": taluka});
        final villages = {
          for (final o in (data["options"] as List? ?? const [])) _key(o is Map ? o["name"] : o),
        }..remove("");
        if (!mounted || _taluka != taluka) return;
        setState(() => _talukaVillages = villages);
      } catch (_) {
        // Without villages the filter still works on the doctors' taluka.
      } finally {
        if (mounted && _taluka == taluka) setState(() => _loadingVillages = false);
      }
    }
    if (!mounted) return;
    setState(() {
      // A choice from another taluka no longer shows in the list: clear it.
      // Chosen doctors stay chosen in another taluka: they are listed as
      // chips and can be removed there.
      if (_selectedFirmId != null && !_shownFirms.any((f) => f["_id"] == _selectedFirmId)) {
        _selectedFirmId = null;
        _selectedFirmName = null;
      }
    });
  }

  @override
  void initState() {
    super.initState();
    _loadDoctors();
    _loadTaken();
  }

  static String _dayKey(DateTime d) =>
      "${d.year.toString().padLeft(4, "0")}-${d.month.toString().padLeft(2, "0")}-${d.day.toString().padLeft(2, "0")}";

  bool _isTaken(dynamic doctor) =>
      _takenIds.contains(_clean(doctor["_id"])) || _takenNames.contains(_clean(doctor["name"]).toLowerCase());

  /// Which doctors already have a visit on the chosen date.
  Future<void> _loadTaken() async {
    final day = _dayKey(_selectedDate);
    setState(() => _loadingTaken = true);
    try {
      final data = await ApiClient.instance.get("/visits/plan", query: {"date": day});
      if (!mounted || _dayKey(_selectedDate) != day) return;
      setState(() {
        _takenIds = {for (final id in (data["doctorIds"] as List? ?? const [])) id.toString()};
        _takenNames = {for (final n in (data["doctorNames"] as List? ?? const [])) n.toString().toLowerCase()};
        // A doctor already visited that day cannot be planned again.
        _selectedDoctorIds.removeWhere((id) => _isTaken(_doctorById(id) ?? {"_id": id}));
      });
    } catch (_) {
      // An older server: it still refuses a second visit when saving.
    } finally {
      if (mounted && _dayKey(_selectedDate) == day) setState(() => _loadingTaken = false);
    }
  }

  Map? _doctorById(String id) {
    for (final d in _doctors) {
      if (d is Map && _clean(d["_id"]) == id) return d;
    }
    return null;
  }

  /// Search and tick any number of doctors; ones already visited on the
  /// chosen day are shown but cannot be ticked.
  Future<void> _pickDoctors() async {
    final labels = _doctorLabels; // label → id, in this taluka
    final picked = {..._selectedDoctorIds};
    var query = "";
    final done = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheet) {
          final words = query.toLowerCase().split(RegExp(r"\s+")).where((w) => w.isNotEmpty);
          final shown = labels.entries
              .where((e) => words.every(e.key.toLowerCase().contains))
              .toList();
          return Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
            child: SizedBox(
              height: MediaQuery.of(sheetContext).size.height * 0.85,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 8, 4),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            "Select doctors · ${picked.length} selected",
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                          ),
                        ),
                        FilledButton(
                          onPressed: () => Navigator.pop(sheetContext, true),
                          child: const Text("Done"),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: TextField(
                      autofocus: false,
                      decoration: const InputDecoration(
                        prefixIcon: Icon(Icons.search),
                        hintText: "Search name, hospital or village",
                      ),
                      onChanged: (v) => setSheet(() => query = v.trim()),
                    ),
                  ),
                  Expanded(
                    child: shown.isEmpty
                        ? const Center(child: Text("No doctor matches"))
                        : ListView.builder(
                            itemCount: shown.length,
                            itemBuilder: (_, i) {
                              final id = shown[i].value;
                              final taken = _isTaken(_doctorById(id) ?? {"_id": id});
                              return CheckboxListTile(
                                value: taken ? false : picked.contains(id),
                                onChanged: taken
                                    ? null
                                    : (v) => setSheet(() => v == true ? picked.add(id) : picked.remove(id)),
                                title: Text(shown[i].key),
                                subtitle: taken
                                    ? Text(
                                        "Already planned on ${fmtDate(_dayKey(_selectedDate))}",
                                        style: const TextStyle(color: Colors.redAccent),
                                      )
                                    : null,
                                controlAffinity: ListTileControlAffinity.leading,
                                dense: true,
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (done != true || !mounted) return;
    setState(() {
      _selectedDoctorIds
        ..clear()
        ..addAll(picked);
      if (picked.isNotEmpty) {
        // Doctors OR a chemist / hospital, not both.
        _selectedFirmId = null;
        _selectedFirmName = null;
      }
    });
  }

  Future<void> _loadDoctors() async {
    try {
      // Labs has no `/contacts` endpoint. Doctors are served from `/doctors`.
      final results = await Future.wait([
        ApiClient.instance.get("/doctors"),
        ApiClient.instance.get("/firms"),
        // Every taluka the admin added; an old server without the masters
        // endpoint just leaves the filter at "All talukas".
        ApiClient.instance.get("/masters/locations", query: {"type": "taluka"}).catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      // Keep the master's own spelling (villages are looked up by it); one
      // entry per taluka whatever the case.
      final talukas = <String, String>{};
      for (final o in (results[2]["options"] as List? ?? const [])) {
        final name = _clean(o is Map ? o["name"] : o);
        if (name.isNotEmpty) talukas.putIfAbsent(name.toUpperCase(), () => name);
      }
      setState(() {
        _doctors = results[0]["items"] ?? [];
        _firms = results[1]["items"] ?? [];
        _talukas = talukas.values.toList()..sort((a, b) => a.toUpperCase().compareTo(b.toUpperCase()));
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        showError(context, "Failed to load doctors: $e");
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _planVisit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_selectedDoctorIds.isEmpty && _selectedFirmId == null) {
      showError(context, "Please select doctors or a chemist / hospital");
      return;
    }

    setState(() => _saving = true);
    try {
      final payload = {
        if (_selectedFirmId != null) ...{
          "firmId": _selectedFirmId,
          "firmName": _selectedFirmName,
        } else
          "doctors": [
            for (final id in _selectedDoctorIds)
              {"doctorId": id, "doctorName": _clean(_doctorById(id)?["name"])},
          ],
        // The calendar day only: no time, so no time-zone shift.
        "plannedDate": _dayKey(_selectedDate),
        "modeOfTransport": _transportMode,
      };

      final data = await ApiClient.instance.post("/visits/plan", payload);

      if (!mounted) return;
      final count = (data["visits"] as List?)?.length ?? 1;
      showMessage(context, count == 1 ? "Visit planned successfully!" : "$count visits planned successfully!");
      Navigator.of(context).pop(true); // Return true to refresh list
    } on ApiException catch (e) {
      if (!mounted) return;
      showError(context, e.message);
      // Someone planned one of these meanwhile: refresh what is taken.
      if (e.statusCode == 409) _loadTaken();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text("Plan Visit")),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Form(
              key: _formKey,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // Doctor Selection
                  Container(
                    padding: const EdgeInsets.all(12),
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: AppTheme.indigo.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          "Select Doctor",
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 12),
                        // Pick the taluka first (every taluka the admin
                        // added): only doctors and chemists / hospitals
                        // whose address is in it are listed below.
                        PickerField(
                          label: "Taluka",
                          value: _taluka,
                          options: [_allTalukas, ..._talukas],
                          icon: Icons.location_city_rounded,
                          onChanged: _onTalukaChanged,
                        ),
                        Padding(
                          padding: const EdgeInsets.only(top: 6, bottom: 12, left: 4),
                          child: Text(
                            _loadingVillages
                                ? "Loading $_taluka…"
                                : _taluka == _allTalukas
                                    ? "${_doctors.length} doctors · ${_firms.length} chemists / hospitals"
                                    : "${_shownDoctors.length} doctors · ${_shownFirms.length} chemists / hospitals in $_taluka taluka",
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ),
                        // Searchable: tap, then type a name, hospital or village.
                        if (_shownDoctors.isEmpty)
                          InputDecorator(
                            decoration: const InputDecoration(labelText: "Doctor", enabled: false),
                            child: Text("No doctors in $_taluka taluka", style: const TextStyle(color: Colors.grey)),
                          )
                        else
                          InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: _loadingTaken ? null : _pickDoctors,
                            child: InputDecorator(
                              decoration: const InputDecoration(
                                labelText: "Doctors (select one or more)",
                                suffixIcon: Icon(Icons.search_rounded),
                              ),
                              child: Text(
                                _loadingTaken
                                    ? "Checking planned visits…"
                                    : _selectedDoctorIds.isEmpty
                                        ? "Tap to select doctors"
                                        : "${_selectedDoctorIds.length} doctor(s) selected",
                              ),
                            ),
                          ),
                        if (_selectedDoctorIds.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                for (final id in _selectedDoctorIds)
                                  InputChip(
                                    label: Text(_clean(_doctorById(id)?["name"])),
                                    onDeleted: () => setState(() => _selectedDoctorIds.remove(id)),
                                  ),
                              ],
                            ),
                          ),
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 12),
                          child: Row(
                            children: [
                              Expanded(child: Divider()),
                              Padding(
                                padding: EdgeInsets.symmetric(horizontal: 12),
                                child: Text("OR", style: TextStyle(fontWeight: FontWeight.bold)),
                              ),
                              Expanded(child: Divider()),
                            ],
                          ),
                        ),
                        if (_shownFirms.isEmpty)
                          InputDecorator(
                            decoration: const InputDecoration(labelText: "Select Chemist / Hospital", enabled: false),
                            child: Text("No chemists / hospitals in $_taluka taluka", style: const TextStyle(color: Colors.grey)),
                          )
                        else
                          PickerField(
                            key: ValueKey("firm:$_taluka:${_talukaVillages.length}"),
                            label: "Select Chemist / Hospital",
                            value: _labelFor(_firmLabels, _selectedFirmId),
                            options: _firmLabels.keys.toList(),
                            icon: Icons.search_rounded,
                            onChanged: (label) {
                              final id = _firmLabels[label];
                              setState(() {
                                _selectedFirmId = id;
                                _selectedFirmName = _clean(
                                    _firms.firstWhere((f) => f["_id"] == id, orElse: () => {})["name"]);
                                _selectedDoctorIds.clear();
                              });
                            },
                          ),
                      ],
                    ),
                  ),

                  // Date Selection
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.calendar_today, color: AppTheme.indigo),
                      title: const Text("Visit Date"),
                      subtitle: Text(
                        "${_selectedDate.day}/${_selectedDate.month}/${_selectedDate.year}",
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      trailing: const Icon(Icons.arrow_forward_ios, size: 16),
                      onTap: () async {
                        final date = await showDatePicker(
                          context: context,
                          initialDate: _selectedDate,
                          firstDate: DateTime.now(),
                          lastDate: DateTime.now().add(const Duration(days: 365)),
                        );
                        if (date != null) {
                          setState(() => _selectedDate = date);
                          _loadTaken();
                        }
                      },
                    ),
                  ),

                  const SizedBox(height: 16),

                  // Transport Mode
                  const Text(
                    "Mode of Transport",
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  ...["Bike", "Car", "Public Transport"].map((mode) {
                    return RadioListTile<String>(
                      title: Text(mode),
                      value: mode,
                      groupValue: _transportMode,
                      onChanged: (v) => setState(() => _transportMode = v!),
                      activeColor: AppTheme.indigo,
                    );
                  }).toList(),

                  const SizedBox(height: 24),
                  BusyButton(
                    label: _selectedDoctorIds.length > 1 ? "Plan ${_selectedDoctorIds.length} Visits" : "Plan Visit",
                    busy: _saving,
                    onPressed: _planVisit,
                  ),
                ],
              ),
            ),
    );
  }
}
