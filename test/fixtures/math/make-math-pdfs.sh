#!/bin/sh
# Régénère les PDF de maths de test (cinq façons de produire le même cours). Demande pdflatex et xelatex.
# Usage : sh test/fixtures/math/make-math-pdfs.sh      (les PDF sont déjà dans le dépôt : inutile pour lancer les tests)
set -e
cd "$(dirname "$0")"
mk() { # nom, moteur, préambule
  { printf '%s\n' "$3" '\begin{document}' '\input{corps}' '\end{document}'; } > "$1.tex"
  "$2" -interaction=nonstopmode -halt-on-error "$1.tex" > /dev/null
  rm -f "$1.aux" "$1.log" "$1.tex"
}
BASE='\usepackage[utf8]{inputenc}
\usepackage{amsmath,amssymb}
\usepackage[a4paper,margin=2.5cm]{geometry}'
mk A_pdflatex_cm pdflatex "\\documentclass[10pt]{article}
$BASE"
mk B_pdflatex_cm_unicodemap pdflatex "\\documentclass[10pt]{article}
$BASE
\\input{glyphtounicode}\\pdfgentounicode=1"
mk C_pdflatex_times pdflatex "\\documentclass[10pt]{article}
$BASE
\\usepackage{times}"
mk D_xelatex_lmmath xelatex "\\documentclass[10pt]{article}
\\usepackage{amsmath}
\\usepackage[a4paper,margin=2.5cm]{geometry}
\\usepackage{unicode-math}
\\setmainfont{Latin Modern Roman}
\\setmathfont{Latin Modern Math}"
mk E_twocolumn_cm pdflatex "\\documentclass[10pt,twocolumn]{article}
$BASE"
echo "PDF de test régénérés."
