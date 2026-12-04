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
                        DropdownButtonFormField<String>(
                          value: _selectedDoctorId,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: "Doctor",
                            border: OutlineInputBorder(),
                          ),
                          items: _doctors.map((doctor) {
                            return DropdownMenuItem<String>(
                              value: doctor["_id"],
                              child: Text(
                                "${doctor["name"]} - ${doctor["hospitalName"] ?? "N/A"}",
                                overflow: TextOverflow.ellipsis,
                              ),
                            );
                          }).toList(),
                          onChanged: (value) {
                            setState(() {
                              _selectedDoctorId = value;
                              _selectedDoctorName = _doctors
                                  .firstWhere((d) => d["_id"] == value)["name"];
                              // Doctor OR chemist / hospital, not both.
                              _selectedFirmId = null;
                              _selectedFirmName = null;
                            });
                          },
                          validator: (v) => v == null && _selectedFirmId == null
                              ? "Select a doctor or a chemist / hospital"
                              : null,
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
                        DropdownButtonFormField<String>(
                          value: _selectedFirmId,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: "Select Chemist / Hospital",
                            border: OutlineInputBorder(),
                          ),
                          items: _firms.map((firm) {
                            final type = (firm["firmType"] ?? "").toString();
                            final city = (firm["city"] ?? "").toString();
                            final extra = [type, city].where((s) => s.isNotEmpty).join(", ");
                            return DropdownMenuItem<String>(
                              value: firm["_id"],
                              child: Text(
                                extra.isEmpty ? "${firm["name"]}" : "${firm["name"]} - $extra",
                                overflow: TextOverflow.ellipsis,
                              ),
                            );
                          }).toList(),
                          onChanged: (value) {
                            setState(() {
                              _selectedFirmId = value;
                              _selectedFirmName = _firms
                                  .firstWhere((f) => f["_id"] == value)["name"];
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
