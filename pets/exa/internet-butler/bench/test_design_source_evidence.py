import importlib.util, pathlib, unittest
path=pathlib.Path(__file__).resolve().parents[1]/"scripts"/"design-source-evidence.py"
spec=importlib.util.spec_from_file_location("design_evidence",path)
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
class DesignEvidence(unittest.TestCase):
 def test_selected_section_marker_binding(self):
  for source in mod.SOURCES:
   raw=("<h1>Understanding "+source["criterion"]+"</h1><h2>Success Criterion (SC)</h2><p>Original synthetic criterion fixture "+' '.join(source["terms"])+" with enough text for fixture.</p><h2>Intent</h2><p>not retained</p>").encode()
   result=mod.observe_html(source,raw)
   self.assertEqual(len(result["section_sha256"]),64)
   self.assertTrue(result["specific_section_markers_verified"])
   self.assertFalse(result["conformance_certified"])
   self.assertNotIn("Original synthetic criterion fixture",str(result))
 def test_wrong_document_and_missing_marker_refused(self):
  with self.assertRaises(ValueError):mod.observe_html(mod.SOURCES[0],b'<h1>Wrong page</h1>')
 def test_unavailable_stays_unknown(self):
  def fail(_):raise OSError("mock unavailable")
  result=mod.research(fail)
  self.assertEqual(len(result["sources"]),3)
  self.assertTrue(all(x["status"]=="unavailable" and not x["full_document_read"] for x in result["sources"]))
if __name__=="__main__":unittest.main()
