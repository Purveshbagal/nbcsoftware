import "dart:async";

import "package:flutter/material.dart";
import "package:url_launcher/url_launcher.dart";

import "../app_theme.dart";
import "../services/api_client.dart";
import "../widgets/address_fields.dart";
import "../widgets/common.dart";
import "add_doctor_enhanced_screen.dart";

/// Doctors and firms (chemists, hospitals, stockists) the employee covers.
/// In [pickMode] tapping a row returns it to the caller.
class DirectoryScreen extends StatefulWidget {
  final String initialType;
  final bool pickMode;
  const DirectoryScreen({super.key, this.initialType = "doctor", this.pickMode = false});

  @override
  State<DirectoryScreen> createState() => _DirectoryScreenState();
}

class _DirectoryScreenState extends State<DirectoryScreen> {
  late String _type = widget.initialType;
  final _loader = GlobalKey<LoadViewState<List<Json>>>();
  String _query = "";
  Timer? _debounce;
  Timer? _approvalRefresh;

  String get _path => _type == "doctor" ? "/doctors" : "/firms";

  @override
  void dispose() {
    _debounce?.cancel();
    _approvalRefresh?.cancel();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // A doctor can be approved from the web while this screen stays open.
    // Refreshing makes the Pending badge disappear without asking the employee
    // to close or manually refresh the app.
    _approvalRefresh ??= Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted && _type == "doctor") _loader.currentState?.reload();
    });
  }

  Future<List<Json>> _load() => ApiClient.instance.list(_path, query: _query.isEmpty ? null : {"q": _query});

  void _search(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 400), () {
      _query = value.trim();
      _loader.currentState?.reload();
    });
  }

  Future<void> _add() async {
    final created = await Navigator.of(context).push<Json>(
      MaterialPageRoute(
        builder: (_) => _type == "doctor"
            ? const AddDoctorEnhancedScreen()
            : AddContactScreen(type: _type),
      ),
    );
    if (created == null || !mounted) return;
    if (widget.pickMode) {
      Navigator.of(context).pop(created);
    } else {
      _loader.currentState?.reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDoctor = _type == "doctor";
    return Scaffold(
      appBar: AppBar(title: Text(widget.pickMode ? (isDoctor ? "Choose doctor" : "Choose firm") : "Doctors & Firms")),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _add,
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: Text(isDoctor ? "Add doctor" : "Add firm"),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
            child: Column(
              children: [
                if (!widget.pickMode) ...[
                  SizedBox(
                    width: double.infinity,
                    child: SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: "doctor", label: Text("Doctors")),
                        ButtonSegment(value: "firm", label: Text("Chemists / Hospitals")),
                      ],
                      selected: {_type},
                      onSelectionChanged: (s) {
                        setState(() => _type = s.first);
                        _loader.currentState?.reload();
                      },
                    ),
                  ),
                  const SizedBox(height: 10),
                ],
                TextField(
                  decoration: InputDecoration(
                    hintText: isDoctor ? "Search name, UIN ID, hospital or city" : "Search name, contact or city",
                    prefixIcon: const Icon(Icons.search_rounded),
                  ),
                  onChanged: _search,
                ),
              ],
            ),
          ),
          Expanded(
            child: LoadView<List<Json>>(
              key: _loader,
              load: _load,
              builder: (context, items) {
                if (items.isEmpty) {
                  return ListView(
                    children: [
                      EmptyState(
                        icon: isDoctor ? Icons.medical_services_rounded : Icons.storefront_rounded,
                        message: _query.isEmpty
                            ? "Nobody in your area yet. Add the first one with the button below."
                            : "No match for “$_query”.",
                      ),
                    ],
                  );
                }
                return ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                  itemCount: items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (context, i) {
                    final item = items[i];
                    final name = isDoctor ? "${str(item["prefix"]).isEmpty ? "Dr" : item["prefix"]}. ${item["name"]}" : str(item["name"]);
                    final detail = isDoctor
                        ? [str(item["speciality"]), str(item["hospitalName"])].where((s) => s.isNotEmpty).join(" · ")
                        : [str(item["firmType"]), str(item["contactPerson"])].where((s) => s.isNotEmpty).join(" · ");
                    final phone = str(item["contactNo"]);
                    final uin = isDoctor ? str(item["uinId"]) : "";
                    final approvalStatus = str(item["approvalStatus"]);
                    return Card(
                      child: ListTile(
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                        leading: CircleAvatar(
                          backgroundColor: isDoctor ? AppTheme.primarySoft : AppTheme.emeraldSoft,
                          child: Icon(
                            isDoctor ? Icons.medical_services_rounded : Icons.storefront_rounded,
                            color: isDoctor ? AppTheme.indigo : AppTheme.emerald,
                            size: 20,
                          ),
                        ),
                        title: Text.rich(
                          TextSpan(
                            text: name,
                            children: [
                              if (uin.isNotEmpty)
                                TextSpan(
                                  text: "  $uin",
                                  style: const TextStyle(
                                    color: AppTheme.indigo,
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                            ],
                          ),
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        subtitle: Text([detail, str(item["city"])].where((s) => s.isNotEmpty).join("\n")),
                        trailing: widget.pickMode
                            ? const Icon(Icons.chevron_right_rounded)
                            : approvalStatus == "pending"
                                ? const StatusChip("pending")
                                : phone.isEmpty
                                    ? null
                                    : IconButton(
                                        icon: const Icon(Icons.call_rounded, color: AppTheme.emerald),
                                        onPressed: () => launchUrl(Uri.parse("tel:$phone")),
                                      ),
                        onTap: widget.pickMode
                            ? () => Navigator.of(context).pop(item)
                            : isDoctor
                                ? () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => DoctorDetailsScreen(doctor: item)))
                                : null,
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Read-only profile for a doctor saved in the app directory.
class DoctorDetailsScreen extends StatelessWidget {
  final Json doctor;
  const DoctorDetailsScreen({super.key, required this.doctor});

  @override
  Widget build(BuildContext context) {
    final name = "${str(doctor["prefix"]).isEmpty ? "Dr" : doctor["prefix"]}. ${str(doctor["name"])}";
    final rows = <(String, String)>[
      ("UIN ID", str(doctor["uinId"])),
      ("Speciality", str(doctor["speciality"])),
      ("Qualification", str(doctor["qualification"])),
      ("Category", str(doctor["category"])),
      ("Hospital / Clinic", str(doctor["hospitalName"])),
      ("Clinic address", str(doctor["clinicAddress"])),
      ("City", str(doctor["city"])),
      ("Mobile", str(doctor["contactNo"])),
      ("Approval", str(doctor["approvalStatus"]).isEmpty ? "Approved" : str(doctor["approvalStatus"])),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text("Doctor details")),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(name, style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 6),
            Text(str(doctor["hospitalName"]), style: const TextStyle(color: AppTheme.muted)),
          ]))),
          const SizedBox(height: 12),
          Card(child: Column(children: [
            for (final row in rows.where((row) => row.$2.isNotEmpty))
              ListTile(title: Text(row.$1), subtitle: Text(row.$2)),
          ])),
        ],
      ),
    );
  }
}

/// Add a doctor or firm met in the field. Returns the created record.
class AddContactScreen extends StatefulWidget {
  final String type;
  const AddContactScreen({super.key, required this.type});

  @override
  State<AddContactScreen> createState() => _AddContactScreenState();
}

class _AddContactScreenState extends State<AddContactScreen> {
  final _formKey = GlobalKey<FormState>();
  final _values = <String, dynamic>{};
  Map<String, List<String>> _masters = {};
  bool _saving = false;
  // Firm form: "Select doctor" — label shown in the picker → doctor id.
  final Map<String, String> _doctorIdByLabel = {};
  List<String> _pickedDoctors = [];
  bool _loadingDoctors = false;

  bool get _isDoctor => widget.type == "doctor";

  @override
  void initState() {
    super.initState();
    ApiClient.instance
        .masters(_isDoctor ? ["doctor-speciality", "qualification", "doctor-category"] : ["firm-type", "firm-category"])
        .then((m) {
      if (mounted) setState(() => _masters = m);
    });
    if (!_isDoctor) _loadDoctors();
  }

  Future<void> _loadDoctors() async {
    setState(() => _loadingDoctors = true);
    try {
      final doctors = await ApiClient.instance.list("/doctors");
      final map = <String, String>{};
      for (final d in doctors) {
        final place = [str(d["hospitalName"]), str(d["city"])].where((s) => s.isNotEmpty).join(", ");
        final base = place.isEmpty ? str(d["name"]) : "${str(d["name"])} · $place";
        var label = base;
        for (var n = 2; map.containsKey(label); n++) {
          label = "$base ($n)";
        }
        map[label] = str(d["_id"]);
      }
      if (mounted) setState(() => _doctorIdByLabel..clear()..addAll(map));
    } catch (e) {
      if (mounted) showError(context, "Could not load doctors: $e");
    } finally {
      if (mounted) setState(() => _loadingDoctors = false);
    }
  }

  Widget _text(String key, String label, {bool required = false, TextInputType? keyboard, int lines = 1, bool doctorName = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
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

  Widget _pick(String key, String label, String master, {List<String> fallback = const [], bool required = false}) {
    final options = _masters[master]?.isNotEmpty == true ? _masters[master]! : fallback;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PickerField(
        label: label,
        value: _values[key] as String?,
        options: options,
        required: required,
        onChanged: (v) => setState(() => _values[key] = v),
      ),
    );
  }

  /// Section heading, the same as on the Add Doctor form.
  Widget _section(String title, {bool first = false}) => Padding(
        padding: EdgeInsets.only(top: first ? 0 : 8, bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!first) ...[const Divider(), const SizedBox(height: 8)],
            Text(title, style: Theme.of(context).textTheme.titleMedium),
          ],
        ),
      );

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) {
      showError(context, "Please fill in the required fields.");
      return;
    }
    setState(() => _saving = true);
    try {
      final data = await ApiClient.instance.post(_isDoctor ? "/doctors" : "/firms", {
        ..._values,
        if (!_isDoctor) "doctorIds": [for (final l in _pickedDoctors) _doctorIdByLabel[l]].whereType<String>().toList(),
      });
      if (!mounted) return;
      showMessage(context, _isDoctor ? "Doctor added." : "Chemist / hospital sent for admin approval.");
      Navigator.of(context).pop(data["item"] as Json);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_isDoctor ? "Add doctor" : "Add chemist / hospital")),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_isDoctor) ...[
              _text("name", "Doctor name", required: true, doctorName: true),
              _text("hospitalName", "Hospital / clinic"),
              _pick("speciality", "Speciality", "doctor-speciality"),
              _pick("qualification", "Qualification", "qualification"),
              _pick("category", "Category", "doctor-category"),
              _pick("gender", "Gender", "", fallback: const ["male", "female", "other"]),
              _text("contactNo", "Mobile", keyboard: TextInputType.phone),
              _text("email", "Email", keyboard: TextInputType.emailAddress),
              _text("clinicAddress", "Clinic address", lines: 2),
              _text("city", "City"),
              _text("pincode", "PIN code", keyboard: TextInputType.number),
            ] else ...[
              Container(
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(
                  color: AppTheme.indigo.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppTheme.indigo.withValues(alpha: 0.3)),
                ),
                child: const Row(
                  children: [
                    Icon(Icons.info_outline, color: AppTheme.indigo, size: 20),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        "Chemist / hospital will be pending admin approval.",
                        style: TextStyle(fontSize: 12, color: AppTheme.navy),
                      ),
                    ),
                  ],
                ),
              ),

              _section("Firm Information", first: true),
              _text("name", "Firm Name", required: true),
              _pick("firmType", "Type", "firm-type",
                  fallback: const ["Chemist", "Hospital", "Stockist", "Distributor"], required: true),
              _pick("firmCategory", "Category", "firm-category"),
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _loadingDoctors
                    ? const InputDecorator(
                        decoration: InputDecoration(labelText: "Linked Doctors"),
                        child: Text("Loading doctors..."),
                      )
                    : MultiPickerField(
                        label: "Linked Doctors",
                        values: _pickedDoctors,
                        options: _doctorIdByLabel.keys.toList(),
                        onChanged: (v) => setState(() => _pickedDoctors = v),
                      ),
              ),

              _section("Contact Information"),
              _text("contactPerson", "Contact Person"),
              _text("contactNo", "Mobile Number", keyboard: TextInputType.phone),
              _text("email", "Email", keyboard: TextInputType.emailAddress),

              _section("Address Information"),
              AddressFields(values: _values),

              _section("Licence & Tax Details"),
              _text("drugLicenseNumber", "Drug Licence No."),
              _text("gstin", "GSTIN"),
            ],
            const SizedBox(height: 8),
            BusyButton(label: _isDoctor ? "Save" : "Save Chemist / Hospital", busy: _saving, onPressed: _save),
          ],
        ),
      ),
    );
  }
}
