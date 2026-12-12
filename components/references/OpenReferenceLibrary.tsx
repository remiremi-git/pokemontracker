import {useContext} from "react";
import {BookOpen} from "lucide-react";
import {ReferenceNavigation} from "./ReferenceNavigation";

export function OpenReferenceLibrary() {
  const open = useContext(ReferenceNavigation);
  return <button type="button" className="open-reference-library" onClick={()=>open?.("library")}><BookOpen size={15}/> References</button>;
}
