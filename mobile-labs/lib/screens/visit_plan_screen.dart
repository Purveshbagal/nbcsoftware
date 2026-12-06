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
  String? _selectedDoctorId;
  String? _selectedDoctorName;
  List<dynamic> _firms = [];
  String? _selectedFirmId;
  String? _selectedFirmName;
  DateTime _selectedDate = DateTime.now();
  String _transportMode = "Bike";
  bool _loading = true;
  bool _saving = false;

  // ------------------------------------------------------------ city filter

  static const _allCities = "All cities";
  String _city = _allCities;

  static String _clean(Object? v) => (v ?? "").toString().trim();

  /// Where a doctor / firm is: city, else village, else taluka.
  static String _placeOf(dynamic item) {
    for (final key in ["city", "village", "taluka"]) {
      final v = _clean(item[key]);
      if (v.isNotEmpty) return v;
    }
    return "";
  }

  /// Every city (or village / taluka) the doctors and chemists are in, A–Z.
  List<String> get _cityOptions {
    final seen = <String, String>{};
    for (final item in [..._doctors, ..._firms]) {
      final place = _placeOf(item);
      if (place.isNotEmpty) seen.putIfAbsent(place.toUpperCase(), () => place.toUpperCase());
    }
    final list = seen.values.toList()..sort();
    return [_allCities, ...list];
  }

  /// In the chosen city: its city, village, taluka or district matches.
  bool _inCity(dynamic item) {
    if (_city == _allCities) return true;
    final wanted = _city.toUpperCase();
    return ["city", "village", "taluka", "district"].any((k) => _clean(item[k]).toUpperCase() == wanted);
  }

  List<dynamic> get _shownDoctors => _doctors.where(_inCity).toList();
  List<dynamic> get _shownFirms => _firms.where(_inCity).toList();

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

  void _onCityChanged(String city) {
    setState(() {
      _city = city;
      // A choice from another city no longer shows in the list: clear it.
      if (_selectedDoctorId != null && !_shownDoctors.any((d) => d["_id"] == _selectedDoctorId)) {
        _selectedDoctorId = null;
        _selectedDoctorName = null;
      }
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
  }

  Future<void> _loadDoctors() async {
    try {
      // Labs has no `/contacts` endpoint. Doctors are served from `/doctors`.
      final results = await Future.wait([
        ApiClient.instance.get("/doctors"),
        ApiClient.instance.get("/firms"),
      ]);
      if (!mounted) return;
      setState(() {
        _doctors = results[0]["items"] ?? [];
        _firms = results[1]["items"] ?? [];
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
    if (_selectedDoctorId == null && _selectedFirmId == null) {
      showError(context, "Please select a doctor or a chemist / hospital");
      return;
    }

    setState(() => _saving = true);
    try {
      final payload = {
        if (_selectedFirmId != null) ...{
          "firmId": _selectedFirmId,
          "firmName": _selectedFirmName,
        } else ...{
          "doctorId": _selectedDoctorId,
          "doctorName": _selectedDoctorName,
        },
        "plannedDate": _selectedDate.toIso8601String(),
        "modeOfTransport": _transportMode,
      };

      await ApiClient.instance.post("/visits/plan", payload);

      if (!mounted) return;
      showMessage(context, "Visit planned successfully!");
      Navigator.of(context).pop(true); // Return true to refresh list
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
                        // Pick the city first: only its doctors and
                        // chemists / hospitals are listed below.
                        PickerField(
                          label: "City",
                          value: _city,
                          options: _cityOptions,
                          icon: Icons.location_city_rounded,
                          onChanged: _onCityChanged,
                        ),
                        Padding(
                          padding: const EdgeInsets.only(top: 6, bottom: 12, left: 4),
                          child: Text(
                            _city == _allCities
                                ? "${_doctors.length} doctors · ${_firms.length} chemists / hospitals"
                                : "${_shownDoctors.length} doctors · ${_shownFirms.length} chemists / hospitals in $_city",
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ),
                        // Searchable: tap, then type a name, hospital or city.
                        if (_shownDoctors.isEmpty)
                          InputDecorator(
                            decoration: const InputDecoration(labelText: "Doctor", enabled: false),
                            child: Text("No doctors in $_city", style: const TextStyle(color: Colors.grey)),
                          )
                        else
                          PickerField(
                            // A new city starts a fresh field (cleared choice).
                            key: ValueKey("doctor:$_city"),
                            label: "Doctor",
                            value: _labelFor(_doctorLabels, _selectedDoctorId),
                            options: _doctorLabels.keys.toList(),
                            icon: Icons.search_rounded,
                            onChanged: (label) {
                              final id = _doctorLabels[label];
                              setState(() {
                                _selectedDoctorId = id;
                                _selectedDoctorName = _clean(
                                    _doctors.firstWhere((d) => d["_id"] == id, orElse: () => {})["name"]);
                                // Doctor OR chemist / hospital, not both.
                                _selectedFirmId = null;
                                _selectedFirmName = null;
                              });
                            },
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
                            child: Text("No chemists / hospitals in $_city", style: const TextStyle(color: Colors.grey)),
                          )
                        else
                          PickerField(
                            key: ValueKey("firm:$_city"),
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
                                _selectedDoctorId = null;
                                _selectedDoctorName = null;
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
                    label: "Plan Visit",
                    busy: _saving,
                    onPressed: _planVisit,
                  ),
                ],
              ),
            ),
    );
  }
}
