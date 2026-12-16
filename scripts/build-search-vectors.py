"""Regenerate Atlas's public concept table. Optional, offline, and outside the app build.

Only public concepts authored below may enter this model. There is no data or query input.
Install numpy==2.3.5 onnxruntime==1.23.2 tokenizers==0.22.1 in a scratch environment.
Download tokenizer.json and onnx/model_quantized.onnx from the revision below into a
scratch directory as tokenizer.json and model.onnx. Run this script from that directory.
The weights and tokenizer are Apache-2.0 (Xenova/all-MiniLM-L6-v2, converted from
sentence-transformers/all-MiniLM-L6-v2). Neither is shipped. Artifacts are SHA-256 checked.
"""

import base64
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODEL = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9"
FILES = {
    "model.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
    "tokenizer.json": "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
}

# Each line groups terms used for the same searchable concept. Distinct obligations
# such as claims processing vs cash settlement must remain separate concepts.
CONCEPTS = """
insurance|insurtech|insurance carriers|insurance carrier|insurers|insurer|insurance providers|insurance industry|insurance firms
claims|claim|claim handling|claims handling|claims processing|claim processing|insurance claims|claims management|policyholder losses|loss claims
settlement|settle|settling|payouts|disbursements|settlements|settles
underwriting|underwrite|underwriters|underwrites|underwriter
policies|policy|policyholders
risk|risks
assessment|assess|assessing|assesses|evaluation|evaluate
automation|automate|automated|automating|automates|automatic|automatically
software|apps|applications|application|app|software applications
saas|software as a service
workflow|workflows
enterprise|b2b|business to business
finance|financial|fintech|financial technology
payments|payment|paying|pay|transaction processing|payments processing|payment processing|process payments|processing payments|processes payments
cross border|international transfers|international payments
remittances|remittance|money transfers
merchants|merchant
card issuing|issuing cards|card issuance|issue cards
cards|card
banking|bank|banks|bankers
loans|loan|lending|lenders|lender|lend
credit|creditworthiness
scoring|scores|score
mortgages|mortgage|home loans
fraud|fraudulent
identity|identities|user identities
verification|verify|verifies|verifying|checks|validation
authentication|authenticate|mfa|passwordless|authenticating
access|permissions|privileges
compliance|regulatory compliance|regulations|regulatory
money laundering|aml|anti money laundering
kyc|know your customer|know your client
accounting|accountants|bookkeeping|bookkeepers
invoicing|invoice|invoices
expenses|expense|corporate spend|business spend
accounts payable|ap automation|supplier payments
accounts receivable|ar automation|receivables
payroll|payroll processing
tax|taxation|taxes
treasury|cash management|liquidity management
reconciliation|reconcile|reconciling
wealth management|financial advisors|wealth advisors
crypto|cryptocurrencies|cryptocurrency|digital assets|web3
blockchain|distributed ledger
wallets|wallet|digital wallets
stablecoins|stablecoin
custody|custodians
exchange|exchanges
trading|traders
capital markets|securities markets
cybersecurity|cyber security|infosec|information security|cyber|cyber defence
security|securing|secure|secures|secured
vulnerabilities|vulnerability|security flaws|security weaknesses
malware|malicious software
ransomware|ransom ware
phishing|spear phishing
attacks|attack|cyberattacks|intrusions|breaches
threats|threat|cyber threats
detection|detect|detecting|detects|identify|identifies|identifying
prevention|prevent|stopping|prevents|stop|block|blocking|preventing
protection|protect|protects|protecting|defense|defence|defend|defends
endpoint|endpoints|end point|end points
networks|network
zero trust|zero trust architecture
cloud|cloud based|cloud computing|public cloud
visibility|observability
monitoring|monitor|monitors|tracking|track|tracks|tracker|monitored
logs|logging
incidents|incident
response|respond|responding
privacy|data privacy
encryption|encrypt|encrypted
backup|backups
recovery|restore|disaster recovery
devops|developer operations
developers|developer|programmers|programmer|software engineers|software engineer|coders|coder
testing|tests|test
code|coding|programming|source code|writing code
generation|generating|generate|generates|generated
copilot|copilots|assistants|assistant
debugging|debug|debugger|bug fixing
deployment|deploying|deploy|deployments|deploys
continuous integration|ci cd|continuous delivery
containers|container|kubernetes
infrastructure|infra
api|apis|application programming interface
cloud costs|cloud spend|cloud cost|cloud bills|finops
optimization|optimisation|optimize|optimise|optimizing|optimising|optimizes
reduction|cut|cutting|cuts|reduce|reducing|reduces|lower|lowers
costs|cost|spend|spending|bills|prices
databases|database|data store
analytics|analysis|analysing|analyzing|analyze|analyse
data warehouse|data warehouses|data warehousing
data pipelines|data integration|etl
data governance|data catalog
real time|live
search|retrieval|search engine
vector|vectors
machine learning|ml|deep learning
ai|artificial intelligence
generative|genai
language models|llm|llms|large language models|large language model|language model
foundation models|foundation model|frontier models
model training|training models|train models|training model|train a model
inference|model serving|model inference
agents|agentic|agent
conversational|chatbots|chatbot
speech|voice|audio
transcription|transcribe|transcribing
computer vision|image recognition|machine vision
synthetic|artificially generated
gpu|gpus|graphics processing units|graphics processors
compute|computing|computational
semiconductors|chips|semiconductor|microchips|processors|chip
data centers|data centre|data center|data centres|datacenter|datacenters|datacentres
hardware|devices|device
robotics|robots|robot|robotic
autonomous|self driving|driverless|autonomy
vehicles|cars|car|vehicle|automotive|automobiles
drones|drone|unmanned aerial vehicles|uav
manufacturing|manufacturers|factories|industrial production|factory
industrial|industry 4 0
maintenance|maintain|maintaining
predictive|predict|predicting|predicts|prediction|forecast|forecasting
inspection|inspect|inspecting|inspections
sensors|sensor
space|spaceflight
satellites|satellite
construction|contractors|jobsite|construction sites|builders
real estate|property|properties|proptech
buildings|building|built environment
housing|residential|homes
logistics|freight logistics
supply chain|supply chains|supply chain management
warehouse|warehousing|warehouses|fulfillment centers|fulfilment centers|distribution centers
fulfillment|fulfilment
delivery|deliveries
last mile|final mile
shipping|shipments|shipment
freight|cargo|trucking|truckload
fleet|fleets
routing|routes|route
transportation|transport|mobility
retail|retailers|retailer|stores
commerce|ecommerce|e commerce|online retail
checkout|check out
point of sale|pos
inventory|stock management|stock levels
orders|order
marketplaces|marketplace
customer service|customer support|contact centers|call centers|customer care|contact center|call center
customer relationship management|crm
sales|selling|salespeople
marketing|advertising|ads|adtech
recruiting|recruitment|hiring|recruiters|talent acquisition
human resources|hr|hrtech|workforce|personnel
employees|staff|workers
benefits|employee benefits
collaboration|teamwork|collaborative
productivity|efficiency
procurement|purchasing|sourcing
legal|law firms|lawyers|attorneys|legaltech
contracts|contract|agreements
document|documents|paperwork
education|edtech|educational|schools|learning
students|learners|pupils
training|upskilling
healthcare|health care|healthtech|health|medical|medtech
hospitals|hospital
clinicians|doctors|physicians|practitioners
clinical|clinic|clinics
patients|patient
diagnostics|diagnose|diagnosing|diagnosis|diagnostic|diagnoses
radiology|medical imaging|radiologists
drug discovery|discover drugs|discover medicines|discovering drugs
drug development|developing drugs|pharmaceutical development|drug development pipelines
drugs|drug|pharmaceutical|pharmaceuticals|medicines|medicine|pharma|medications|medication
therapies|therapeutics|therapy|treatments|treatment|treating|treat
biotechnology|biotech|biopharma|biopharmaceutical|biopharmaceuticals
clinical trials|clinical trial|medical trials|human trials
trials|trial
genomics|genetic|genomic|genes
gene editing|crispr
cancer|oncology|tumors|tumours
diabetes|diabetic
mental health|behavioral health|behavioural health|psychiatric|psychiatry
primary care|general practice
telemedicine|telehealth|virtual care|remote consultations
electronic health records|medical records|ehr|emr|electronic medical records
billing|bill processing
revenue cycle|rcm|revenue cycle management
scheduling|schedule|schedules
appointments|appointment
documentation|notes|charting|documenting|scribes|scribe
agriculture|agricultural|agtech|farming|farmers|farms|farmer|farm
food|foods
restaurants|restaurant
climate|climate tech|climatetech|cleantech
energy|power
clean energy|renewable energy|renewables|renewable power
solar|photovoltaics|photovoltaic
wind|wind farms
nuclear|atomic energy
fusion|nuclear fusion
hydrogen|green hydrogen
carbon|co2|carbon dioxide
emissions|emission|greenhouse gases|ghg
decarbonization|decarbonisation|decarbonize|decarbonise
carbon accounting|emissions accounting
capture|capturing|captures
removal|remove|removing|removes
storage|storing|store
batteries|battery
electric|electrification
electric vehicles|electric vehicle|evs|ev|electric cars|electric car|battery powered vehicles|battery powered cars
charging|chargers|charger|charge|recharge|recharging
grid|power grid|electric grid|electricity grid
electricity|electrical
recycling|recycle|recycles|recyclers
waste|waste management
water|clean water
travel|tourism
gaming|games|video games|gamers
streaming|stream
video|videos
music|songs
vision|visual
discovery|discover|discovering|discoveries|discovering new
development|develop|develops|developing|r d
biology|biological
diagnostic test|diagnostic testing
molecules|molecule|molecular
antibodies|antibody
immunotherapy|immunotherapies
cell|cells|cellular
precision medicine|personalized medicine
genetic testing|dna testing
sequencing|sequencers
genome|genomes
therapeutic targets|drug targets
labs|laboratories|laboratory|lab
life sciences|life science
disease|diseases
rare diseases|orphan diseases
testing kits|test kits
digital health|digital healthcare
pharmacies|pharmacy
surgical|surgery|surgeries
hospital systems|health systems|hospital networks
physician practices|medical practices
caregivers|care providers|care professionals
nurses|nursing
care|care delivery
health plans|payers|health insurers
remote|remotely
charging stations|charging station
stations|station
infrastructure as a service|iaas
carbon dioxide removal|carbon removal
long duration|long term
geothermal|geothermal energy
wastewater|sewage
purification|purify|purifying|purifies
hydrogen production|hydrogen generation
electric motors|electric engines
aviation|aircraft
solar panels|solar cells
driver assistance|adas
factory automation|industrial automation
sorting|sorts|sort
picking|pick|picks
packing|pack|packs
inspection cameras|inspection camera
logistics providers|logistics operators
dispatch|dispatching
drivers|driver
routing software|route planning software
storefronts|online stores
small businesses|small firms|smbs|smb|small business
supply|supplies
chain|chains
grocery|groceries
subscriptions|subscription
financial institutions|financial institution
retail banking|consumer banking
neobanks|digital banks
payment processing gateway|payment gateway
recurring|recurrent
credit cards|credit card
debit cards|debit card
transaction|transactions
provisioning|provision
integration|integrate|integrating|integrates|integrations
approvals|approve|approving
operations|operational
reporting|report|reports
audit|auditing|auditors
planning|plan
screening|screen|screens
analytics dashboards|analysis dashboard
collaboration apps|collaboration tools
customer|customers|clients|client
retention|retain|retaining
support|supporting|supports
marketing automation|automating marketing
messaging|messages
management|manage|managing|manages|manager
contracts management|contract management
data loss prevention|dlp
identity and access management|iam
endpoint detection and response|edr
access control|access controls
vulnerability management|vulnerability remediation
threat intelligence|cyber threat intelligence
threat detection|detect threats|detecting threats
continuous monitoring|continuous surveillance
zero emissions|emissions free
network security|network protection
network traffic|network activity
online|internet
internet of things|iot
simulation|simulations|simulator
data|datasets
model|models
ai infrastructure|machine learning infrastructure
machine learning operations|mlops
analytics pipelines|data processing pipelines
pipeline|pipelines
inference engine|inference engines
transformers|transformer
model hosting|hosting models
training data|training datasets
fine tuning|finetuning
natural language processing|nlp
virtual assistant|virtual assistants
audio generation|speech synthesis
customer support automation|automated customer support
data labeling|data labelling|data annotation
model deployment|deploying models
engineering|engineers|engineer
application security|appsec
open source|opensource
running|run|runs
performance|performant
electric vehicle batteries|ev batteries
machine vision systems|computer vision systems
rail|railway
energy storage systems|energy storage
battery recycling|recycling batteries
energy management|power management
satellite imagery|earth observation
industrial equipment|industrial machinery
manufacturing facilities|production facilities
"""

def build():
    for path, checksum in FILES.items():
        if hashlib.sha256(Path(path).read_bytes()).hexdigest() != checksum:
            raise ValueError(f"Check {path} at {MODEL}")
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 1
    session = ort.InferenceSession("model.onnx", settings, providers=["CPUExecutionProvider"])
    tokenizer = Tokenizer.from_file("tokenizer.json")
    tokenizer.enable_padding()
    terms = CONCEPTS.strip().splitlines()
    embeddings = []
    for start in range(0, len(terms), 16):
        texts = [term.replace("|", ", ") for term in terms[start:start+16]]
        encoded = tokenizer.encode_batch(texts)
        mask = np.array([x.attention_mask for x in encoded], dtype=np.int64)
        inputs = {"input_ids": np.array([x.ids for x in encoded], dtype=np.int64),
                  "attention_mask": mask, "token_type_ids": np.zeros_like(mask)}
        hidden = session.run(None, inputs)[0]
        pooled = (hidden * mask[..., None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
        embeddings.extend(pooled / np.linalg.norm(pooled, axis=1, keepdims=True))

    # Compress to 96 principal coordinates. Canonicalize signs to stabilize rebuilds.
    vectors = np.array(embeddings)
    vectors -= vectors.mean(axis=0)
    u, s, _ = np.linalg.svd(vectors, full_matrices=False)
    projected = u[:, :96] * s[:96]
    largest = abs(projected).argmax(axis=0)
    projected *= np.sign(projected[largest, np.arange(96)])
    scaled = projected / np.max(abs(projected), axis=1, keepdims=True)
    entries = dict(zip(terms, [base64.b64encode(v.tobytes()).decode()
                              for v in np.rint(scaled * 127).astype(np.int8)], strict=True))
    path = Path(__file__).resolve().parents[1] / "src" / "lib" / "searchVectors.json"
    path.write_text(json.dumps(entries, indent=2) + "\n")


if __name__ == "__main__":
    build()
