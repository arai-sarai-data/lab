// サイト：病気の重さと研究の量のずれ（WHO 世界保健推計 GHE × OpenAlex）
import { getJSON, oaCount, round, log, sleep, MAILTO } from '../lib.mjs';

const oaUrl = params => {
  const q = new URLSearchParams({ ...params, mailto: MAILTO });
  if (process.env.OPENALEX_API_KEY) q.set('api_key', process.env.OPENALEX_API_KEY);
  return `https://api.openalex.org/works?${q}`;
};

const L = (ja, en, zh, ko, es) => ({ ja, en, zh, ko, es });

const WHO = 'https://xmart-api-public.who.int/DEX_CMS/GHE_FULL';
const MIN_DALY_WORLD = 1e6;   // 世界の DALY が100万未満の病気は比の順位から除く（少しの論文で比が大きく動く）
const MIN_DALY_JP = 2e4;      // 日本の表は DALY 2万以上
const MIN_PAPERS = 30;        // 論文が少なすぎると比が不安定

// [WHO の死因コード, 英語名, 日本語, 中国語, 韓国語, スペイン語, OpenAlex の論文タイトル検索（英語）]
// WHO の分類で「その他の〜」のまとめ枠、急性肝炎B・C（重さの大半は肝硬変・肝がんに計上され、検索語と対応しない）、
// 自然災害・集団的暴力・機械的な力による外傷は、論文タイトルで対応づけられないので除く。
// 高血圧性心疾患も除く（2026-12-28：高血圧そのものの研究は病名に「心疾患」が出ず、比が 0.01 と極端に出て見出しを占めていた）。
const CAUSES = [
  [30, 'Tuberculosis', '結核', '结核病', '결핵', 'Tuberculosis', 'tuberculosis'],
  [50, 'Syphilis', '梅毒', '梅毒', '매독', 'Sífilis', 'syphilis'],
  [60, 'Chlamydia', 'クラミジア感染症', '衣原体感染', '클라미디아 감염', 'Clamidia', 'chlamydia OR chlamydial'],
  [70, 'Gonorrhoea', '淋病', '淋病', '임질', 'Gonorrea', 'gonorrhea OR gonorrhoea OR gonococcal'],
  [80, 'Trichomoniasis', 'トリコモナス症', '滴虫病', '트리코모나스증', 'Tricomoniasis', 'trichomoniasis OR "trichomonas vaginalis"'],
  [85, 'Genital herpes', '性器ヘルペス', '生殖器疱疹', '생식기 헤르페스', 'Herpes genital', '"genital herpes" OR "herpes simplex virus type 2" OR "HSV-2"'],
  [100, 'HIV/AIDS', 'HIV/エイズ', '艾滋病毒/艾滋病', 'HIV/에이즈', 'VIH/sida', 'HIV OR "acquired immunodeficiency syndrome"'],
  [110, 'Diarrhoeal diseases', '下痢症', '腹泻病', '설사 질환', 'Enfermedades diarreicas', 'diarrhea OR diarrhoea OR diarrheal OR diarrhoeal OR cholera OR rotavirus'],
  [130, 'Whooping cough', '百日せき', '百日咳', '백일해', 'Tos ferina', 'pertussis OR "whooping cough"'],
  [140, 'Diphtheria', 'ジフテリア', '白喉', '디프테리아', 'Difteria', 'diphtheria'],
  [150, 'Measles', '麻しん（はしか）', '麻疹', '홍역', 'Sarampión', 'measles'],
  [160, 'Tetanus', '破傷風', '破伤风', '파상풍', 'Tétanos', 'tetanus'],
  [170, 'Meningitis', '髄膜炎', '脑膜炎', '수막염', 'Meningitis', 'meningitis'],
  [180, 'Encephalitis', '脳炎', '脑炎', '뇌염', 'Encefalitis', 'encephalitis'],
  [186, 'Acute hepatitis A', '急性A型肝炎', '急性甲型肝炎', '급성 A형 간염', 'Hepatitis A aguda', '"hepatitis A"'],
  [205, 'Acute hepatitis E', '急性E型肝炎', '急性戊型肝炎', '급성 E형 간염', 'Hepatitis E aguda', '"hepatitis E"'],
  [220, 'Malaria', 'マラリア', '疟疾', '말라리아', 'Malaria', 'malaria'],
  [230, 'African trypanosomiasis', 'アフリカ睡眠病', '非洲锥虫病', '아프리카 수면병', 'Tripanosomiasis africana', '"African trypanosomiasis" OR "sleeping sickness" OR "Trypanosoma brucei"'],
  [240, 'Chagas disease', 'シャーガス病', '恰加斯病', '샤가스병', 'Enfermedad de Chagas', 'chagas OR "Trypanosoma cruzi"'],
  [250, 'Schistosomiasis', '住血吸虫症', '血吸虫病', '주혈흡충증', 'Esquistosomiasis', 'schistosomiasis OR schistosoma'],
  [260, 'Leishmaniasis', 'リーシュマニア症', '利什曼病', '리슈만편모충증', 'Leishmaniasis', 'leishmaniasis OR leishmania'],
  [270, 'Lymphatic filariasis', 'リンパ系フィラリア症', '淋巴丝虫病', '림프사상충증', 'Filariasis linfática', '"lymphatic filariasis" OR "Wuchereria bancrofti" OR "Brugia malayi"'],
  [280, 'Onchocerciasis', 'オンコセルカ症（河川盲目症）', '盘尾丝虫病', '회선사상충증', 'Oncocercosis', 'onchocerciasis OR "Onchocerca volvulus"'],
  [285, 'Cysticercosis', '嚢虫症', '囊尾蚴病', '낭미충증', 'Cisticercosis', 'cysticercosis OR neurocysticercosis OR "Taenia solium"'],
  [295, 'Echinococcosis', 'エキノコックス症', '棘球蚴病', '포충증', 'Equinococosis', 'echinococcosis OR echinococcus OR hydatid'],
  [300, 'Dengue', 'デング熱', '登革热', '뎅기열', 'Dengue', 'dengue'],
  [310, 'Trachoma', 'トラコーマ', '沙眼', '트라코마', 'Tracoma', 'trachoma'],
  [315, 'Yellow fever', '黄熱', '黄热病', '황열', 'Fiebre amarilla', '"yellow fever"'],
  [320, 'Rabies', '狂犬病', '狂犬病', '광견병', 'Rabia', 'rabies'],
  [340, 'Ascariasis', '回虫症', '蛔虫病', '회충증', 'Ascariasis', 'ascariasis OR ascaris'],
  [350, 'Trichuriasis', '鞭虫症', '鞭虫病', '편충증', 'Tricuriasis', 'trichuriasis OR trichuris'],
  [360, 'Hookworm disease', '鉤虫症', '钩虫病', '구충증', 'Anquilostomiasis', 'hookworm OR ancylostoma OR necator'],
  [362, 'Food-borne trematodes', '食物由来の吸虫症', '食源性吸虫病', '식품 매개 흡충증', 'Trematodiasis de transmisión alimentaria', 'clonorchiasis OR opisthorchiasis OR fascioliasis OR paragonimiasis OR clonorchis OR opisthorchis OR fasciola OR paragonimus'],
  [365, 'Leprosy', 'ハンセン病', '麻风病', '한센병', 'Lepra', 'leprosy OR "Mycobacterium leprae"'],
  [390, 'Lower respiratory infections', '下気道感染症（肺炎など）', '下呼吸道感染（肺炎等）', '하기도 감염(폐렴 등)', 'Infecciones respiratorias bajas', 'pneumonia OR bronchiolitis OR "lower respiratory" OR influenza OR "respiratory syncytial virus"'],
  [395, 'COVID-19', 'COVID-19', 'COVID-19', 'COVID-19', 'COVID-19', '"COVID-19" OR "SARS-CoV-2"'],
  [400, 'Upper respiratory infections', '上気道感染症（かぜなど）', '上呼吸道感染（感冒等）', '상기도 감염(감기 등)', 'Infecciones respiratorias altas', '"upper respiratory" OR "common cold" OR pharyngitis'],
  [410, 'Otitis media', '中耳炎', '中耳炎', '중이염', 'Otitis media', '"otitis media"'],
  [420, 'Maternal conditions', '妊娠・出産に伴う疾患', '孕产妇疾病', '임신·출산 관련 질환', 'Afecciones maternas', '"maternal mortality" OR "maternal death" OR "postpartum hemorrhage" OR "postpartum haemorrhage" OR preeclampsia OR "pre-eclampsia" OR eclampsia OR "obstructed labour" OR "obstructed labor" OR "maternal sepsis"'],
  [500, 'Preterm birth complications', '早産の合併症', '早产并发症', '조산 합병증', 'Complicaciones del parto prematuro', 'preterm OR prematurity OR "premature infant" OR "premature infants"'],
  [510, 'Birth asphyxia and birth trauma', '新生児仮死・分娩外傷', '出生窒息和产伤', '출생 질식·분만 손상', 'Asfixia y trauma del nacimiento', '"birth asphyxia" OR "perinatal asphyxia" OR "hypoxic-ischemic encephalopathy" OR "hypoxic ischemic encephalopathy" OR "neonatal encephalopathy" OR "birth trauma"'],
  [520, 'Neonatal sepsis and infections', '新生児の敗血症・感染症', '新生儿败血症和感染', '신생아 패혈증·감염', 'Sepsis e infecciones neonatales', '"neonatal sepsis" OR "neonatal infection" OR "neonatal infections"'],
  [550, 'Protein-energy malnutrition', 'たんぱく質・エネルギー栄養失調', '蛋白质-能量营养不良', '단백질·열량 영양실조', 'Desnutrición proteico-calórica', 'malnutrition OR undernutrition OR stunting OR kwashiorkor OR marasmus'],
  [560, 'Iodine deficiency', 'ヨウ素欠乏症', '碘缺乏', '요오드 결핍', 'Deficiencia de yodo', '"iodine deficiency" OR goitre OR goiter'],
  [570, 'Vitamin A deficiency', 'ビタミンA欠乏症', '维生素A缺乏', '비타민 A 결핍', 'Deficiencia de vitamina A', '"vitamin A deficiency"'],
  [580, 'Iron-deficiency anaemia', '鉄欠乏性貧血', '缺铁性贫血', '철결핍성 빈혈', 'Anemia ferropénica', '"iron deficiency" OR "iron-deficiency"'],
  [620, 'Mouth and oropharynx cancers', '口腔・咽頭がん', '口腔和咽部癌', '구강·인두암', 'Cáncer de boca y orofaringe', '"oral cancer" OR "oral squamous cell carcinoma" OR "oral cavity cancer" OR "oropharyngeal cancer" OR "oropharyngeal carcinoma" OR "nasopharyngeal carcinoma" OR "nasopharyngeal cancer"'],
  [630, 'Oesophagus cancer', '食道がん', '食管癌', '식도암', 'Cáncer de esófago', '"esophageal cancer" OR "oesophageal cancer" OR "esophageal carcinoma" OR "esophageal squamous cell carcinoma" OR "esophageal adenocarcinoma" OR "oesophageal adenocarcinoma"'],
  [640, 'Stomach cancer', '胃がん', '胃癌', '위암', 'Cáncer de estómago', '"gastric cancer" OR "stomach cancer" OR "gastric carcinoma" OR "gastric adenocarcinoma"'],
  [650, 'Colon and rectum cancers', '大腸がん', '结直肠癌', '대장암', 'Cáncer colorrectal', '"colorectal cancer" OR "colon cancer" OR "rectal cancer" OR "colorectal carcinoma"'],
  [660, 'Liver cancer', '肝がん', '肝癌', '간암', 'Cáncer de hígado', '"hepatocellular carcinoma" OR "liver cancer"'],
  [670, 'Pancreas cancer', 'すい臓がん', '胰腺癌', '췌장암', 'Cáncer de páncreas', '"pancreatic cancer" OR "pancreatic ductal adenocarcinoma" OR "pancreatic adenocarcinoma"'],
  [680, 'Trachea, bronchus, lung cancers', '肺がん', '肺癌', '폐암', 'Cáncer de pulmón', '"lung cancer" OR "lung adenocarcinoma" OR "non-small cell lung" OR "small cell lung"'],
  [690, 'Melanoma and other skin cancers', '皮膚がん（メラノーマなど）', '皮肤癌（黑色素瘤等）', '피부암(흑색종 등)', 'Cáncer de piel (melanoma y otros)', 'melanoma OR "basal cell carcinoma" OR "cutaneous squamous cell carcinoma" OR "skin cancer"'],
  [700, 'Breast cancer', '乳がん', '乳腺癌', '유방암', 'Cáncer de mama', '"breast cancer" OR "breast carcinoma"'],
  [710, 'Cervix uteri cancer', '子宮頸がん', '宫颈癌', '자궁경부암', 'Cáncer de cuello uterino', '"cervical cancer" OR "cervical carcinoma"'],
  [720, 'Corpus uteri cancer', '子宮体がん', '子宫体癌', '자궁체부암', 'Cáncer de cuerpo uterino', '"endometrial cancer" OR "endometrial carcinoma" OR "uterine cancer"'],
  [730, 'Ovary cancer', '卵巣がん', '卵巢癌', '난소암', 'Cáncer de ovario', '"ovarian cancer" OR "ovarian carcinoma"'],
  [740, 'Prostate cancer', '前立腺がん', '前列腺癌', '전립선암', 'Cáncer de próstata', '"prostate cancer" OR "prostate carcinoma" OR "prostatic adenocarcinoma"'],
  [742, 'Testicular cancer', '精巣がん', '睾丸癌', '고환암', 'Cáncer de testículo', '"testicular cancer" OR "testicular germ cell tumor" OR "testicular germ cell tumour"'],
  [745, 'Kidney cancer', '腎臓がん', '肾癌', '신장암', 'Cáncer de riñón', '"renal cell carcinoma" OR "kidney cancer"'],
  [750, 'Bladder cancer', 'ぼうこうがん', '膀胱癌', '방광암', 'Cáncer de vejiga', '"bladder cancer" OR "urothelial carcinoma"'],
  [751, 'Brain and nervous system cancers', '脳・神経のがん', '脑和神经系统癌', '뇌·신경계 암', 'Cáncer de cerebro y sistema nervioso', 'glioma OR glioblastoma OR "brain tumor" OR "brain tumour" OR medulloblastoma'],
  [752, 'Gallbladder and biliary tract cancer', '胆のう・胆道がん', '胆囊和胆道癌', '담낭·담도암', 'Cáncer de vesícula y vías biliares', '"gallbladder cancer" OR cholangiocarcinoma OR "biliary tract cancer"'],
  [753, 'Larynx cancer', '喉頭がん', '喉癌', '후두암', 'Cáncer de laringe', '"laryngeal cancer" OR "laryngeal carcinoma" OR "laryngeal squamous cell carcinoma"'],
  [754, 'Thyroid cancer', '甲状腺がん', '甲状腺癌', '갑상선암', 'Cáncer de tiroides', '"thyroid cancer" OR "thyroid carcinoma"'],
  [755, 'Mesothelioma', '中皮腫', '间皮瘤', '중피종', 'Mesotelioma', 'mesothelioma'],
  [760, 'Lymphomas, multiple myeloma', '悪性リンパ腫・多発性骨髄腫', '淋巴瘤和多发性骨髓瘤', '림프종·다발골수종', 'Linfomas y mieloma múltiple', 'lymphoma OR "multiple myeloma"'],
  [770, 'Leukaemia', '白血病', '白血病', '백혈병', 'Leucemia', 'leukemia OR leukaemia'],
  [800, 'Diabetes mellitus', '糖尿病', '糖尿病', '당뇨병', 'Diabetes', 'diabetes OR diabetic'],
  [811, 'Thalassaemias', 'サラセミア', '地中海贫血', '지중해빈혈', 'Talasemias', 'thalassemia OR thalassaemia'],
  [812, 'Sickle cell disorders', '鎌状赤血球症', '镰状细胞病', '겸상적혈구병', 'Anemia de células falciformes', '"sickle cell"'],
  [830, 'Depressive disorders', 'うつ病', '抑郁障碍', '우울장애', 'Trastornos depresivos', '(depression OR depressive) NOT "inbreeding depression"'],
  [840, 'Bipolar disorder', '双極性障害', '双相障碍', '양극성 장애', 'Trastorno bipolar', '"bipolar disorder" OR "bipolar disorders" OR "bipolar depression" OR "bipolar I" OR "bipolar II"'],
  [850, 'Schizophrenia', '統合失調症', '精神分裂症', '조현병', 'Esquizofrenia', 'schizophrenia OR schizophrenic'],
  [860, 'Alcohol use disorders', 'アルコール使用障害', '酒精使用障碍', '알코올 사용 장애', 'Trastornos por consumo de alcohol', '"alcohol use disorder" OR "alcohol use disorders" OR "alcohol dependence" OR alcoholism OR "alcohol abuse"'],
  [870, 'Drug use disorders', '薬物使用障害', '药物使用障碍', '약물 사용 장애', 'Trastornos por consumo de drogas', '"opioid use disorder" OR "substance use disorder" OR "substance use disorders" OR "drug use disorder" OR "drug addiction" OR "drug dependence" OR "cocaine use" OR methamphetamine OR "cannabis use disorder" OR "opioid overdose"'],
  [880, 'Anxiety disorders', '不安症', '焦虑障碍', '불안장애', 'Trastornos de ansiedad', '"anxiety disorder" OR "anxiety disorders" OR "generalized anxiety" OR "panic disorder" OR "social anxiety"'],
  [890, 'Eating disorders', '摂食障害', '进食障碍', '섭식장애', 'Trastornos de la conducta alimentaria', '"eating disorder" OR "eating disorders" OR "anorexia nervosa" OR bulimia OR "binge eating"'],
  [900, 'Autism spectrum', '自閉スペクトラム症', '孤独症谱系障碍', '자폐스펙트럼장애', 'Trastorno del espectro autista', 'autism OR autistic OR asperger'],
  [910, 'Childhood behavioural disorders', '子どもの行動障害（ADHDなど）', '儿童行为障碍（多动症等）', '아동 행동장애(ADHD 등)', 'Trastornos de conducta infantil (TDAH, etc.)', 'ADHD OR "attention-deficit" OR "attention deficit" OR "conduct disorder"'],
  [920, 'Idiopathic intellectual disability', '知的障害（原因不明）', '特发性智力障碍', '원인 불명 지적장애', 'Discapacidad intelectual idiopática', '"intellectual disability" OR "intellectual disabilities"'],
  [950, 'Alzheimer disease and other dementias', 'アルツハイマー病・認知症', '阿尔茨海默病和其他痴呆', '알츠하이머병·치매', 'Alzheimer y otras demencias', 'alzheimer OR dementia'],
  [960, 'Parkinson disease', 'パーキンソン病', '帕金森病', '파킨슨병', 'Enfermedad de Parkinson', 'parkinson'],
  [970, 'Epilepsy', 'てんかん', '癫痫', '뇌전증', 'Epilepsia', 'epilepsy OR epileptic'],
  [980, 'Multiple sclerosis', '多発性硬化症', '多发性硬化', '다발경화증', 'Esclerosis múltiple', '"multiple sclerosis"'],
  [990, 'Migraine', '片頭痛', '偏头痛', '편두통', 'Migraña', 'migraine'],
  [1000, 'Non-migraine headache', '片頭痛以外の頭痛', '非偏头痛性头痛', '편두통 외 두통', 'Cefalea no migrañosa', '"tension-type headache" OR "cluster headache" OR "medication-overuse headache" OR "tension headache"'],
  [1030, 'Glaucoma', '緑内障', '青光眼', '녹내장', 'Glaucoma', 'glaucoma'],
  [1040, 'Cataracts', '白内障', '白内障', '백내장', 'Cataratas', 'cataract OR cataracts'],
  [1050, 'Uncorrected refractive errors', '矯正されていない屈折異常（近視など）', '未矫正屈光不正（近视等）', '교정되지 않은 굴절이상(근시 등)', 'Errores de refracción no corregidos', 'myopia OR hyperopia OR presbyopia OR astigmatism OR "refractive error" OR "refractive errors"'],
  [1060, 'Macular degeneration', '加齢黄斑変性', '黄斑变性', '황반변성', 'Degeneración macular', '"macular degeneration"'],
  [1080, 'Hearing loss', '難聴', '听力损失', '난청', 'Pérdida de audición', '"hearing loss" OR deafness OR "hearing impairment"'],
  [1110, 'Rheumatic heart disease', 'リウマチ性心疾患', '风湿性心脏病', '류마티스 심장병', 'Cardiopatía reumática', '"rheumatic heart disease" OR "rheumatic fever"'],
  [1130, 'Ischaemic heart disease', '虚血性心疾患（心筋梗塞など）', '缺血性心脏病', '허혈성 심장질환', 'Cardiopatía isquémica', '"coronary artery disease" OR "coronary heart disease" OR "ischemic heart disease" OR "ischaemic heart disease" OR "myocardial infarction" OR "acute coronary syndrome" OR angina'],
  [1140, 'Stroke', '脳卒中', '脑卒中', '뇌졸중', 'Ictus', '(stroke OR "intracerebral hemorrhage" OR "intracerebral haemorrhage") NOT "stroke volume" NOT "heat stroke"'],
  [1150, 'Cardiomyopathy, myocarditis, endocarditis', '心筋症・心筋炎・心内膜炎', '心肌病、心肌炎、心内膜炎', '심근병증·심근염·심내막염', 'Miocardiopatía, miocarditis, endocarditis', 'cardiomyopathy OR myocarditis OR endocarditis'],
  [1180, 'Chronic obstructive pulmonary disease', 'COPD（慢性閉塞性肺疾患）', '慢性阻塞性肺疾病', '만성폐쇄성폐질환', 'EPOC', 'COPD OR "chronic obstructive pulmonary"'],
  [1190, 'Asthma', 'ぜんそく', '哮喘', '천식', 'Asma', 'asthma OR asthmatic'],
  [1220, 'Peptic ulcer disease', '消化性潰瘍', '消化性溃疡', '소화성 궤양', 'Úlcera péptica', '"peptic ulcer" OR "gastric ulcer" OR "duodenal ulcer"'],
  [1230, 'Cirrhosis of the liver', '肝硬変', '肝硬化', '간경변', 'Cirrosis hepática', 'cirrhosis'],
  [1240, 'Appendicitis', '虫垂炎', '阑尾炎', '충수염', 'Apendicitis', 'appendicitis'],
  [1241, 'Gastritis and duodenitis', '胃炎・十二指腸炎', '胃炎和十二指肠炎', '위염·십이지장염', 'Gastritis y duodenitis', 'gastritis OR duodenitis'],
  [1242, 'Paralytic ileus and intestinal obstruction', '腸閉塞', '肠梗阻', '장폐색', 'Íleo y obstrucción intestinal', 'ileus OR "intestinal obstruction" OR "bowel obstruction"'],
  [1244, 'Inflammatory bowel disease', '炎症性腸疾患', '炎症性肠病', '염증성 장질환', 'Enfermedad inflamatoria intestinal', '"inflammatory bowel disease" OR crohn OR "ulcerative colitis"'],
  [1246, 'Gallbladder and biliary diseases', '胆石・胆のう炎など', '胆囊和胆道疾病', '담석·담낭염 등', 'Enfermedades de la vesícula y vías biliares', 'cholelithiasis OR gallstone OR gallstones OR cholecystitis OR choledocholithiasis'],
  [1248, 'Pancreatitis', 'すい炎', '胰腺炎', '췌장염', 'Pancreatitis', 'pancreatitis'],
  [1270, 'Kidney diseases', '腎臓病', '肾脏疾病', '신장 질환', 'Enfermedades renales', '"chronic kidney disease" OR "kidney disease" OR "renal disease" OR "end-stage renal" OR "diabetic nephropathy" OR glomerulonephritis'],
  [1280, 'Benign prostatic hyperplasia', '前立腺肥大症', '良性前列腺增生', '전립선비대증', 'Hiperplasia benigna de próstata', '"benign prostatic hyperplasia" OR "prostatic hyperplasia"'],
  [1290, 'Urolithiasis', '尿路結石', '尿路结石', '요로결석', 'Urolitiasis', 'urolithiasis OR nephrolithiasis OR "kidney stone" OR "kidney stones" OR "urinary stone" OR "renal stone"'],
  [1310, 'Infertility', '不妊', '不孕不育', '난임', 'Infertilidad', 'infertility'],
  [1320, 'Gynecological diseases', '婦人科疾患（子宮内膜症など）', '妇科疾病（子宫内膜异位症等）', '부인과 질환(자궁내막증 등)', 'Enfermedades ginecológicas', 'endometriosis OR "uterine fibroid" OR "uterine fibroids" OR "uterine leiomyoma" OR "polycystic ovary" OR "pelvic organ prolapse" OR premenstrual'],
  [1330, 'Skin diseases', '皮膚の病気', '皮肤病', '피부 질환', 'Enfermedades de la piel', 'dermatitis OR eczema OR psoriasis OR acne OR "alopecia areata" OR urticaria OR scabies OR tinea'],
  [1350, 'Rheumatoid arthritis', '関節リウマチ', '类风湿关节炎', '류마티스 관절염', 'Artritis reumatoide', '"rheumatoid arthritis"'],
  [1360, 'Osteoarthritis', '変形性関節症', '骨关节炎', '골관절염', 'Artrosis', 'osteoarthritis'],
  [1370, 'Gout', '痛風', '痛风', '통풍', 'Gota', 'gout'],
  [1380, 'Back and neck pain', '腰痛・首の痛み', '腰背和颈部疼痛', '요통·목 통증', 'Dolor de espalda y cuello', '"low back pain" OR "back pain" OR "neck pain"'],
  [1400, 'Congenital anomalies', '先天異常', '先天性异常', '선천 이상', 'Anomalías congénitas', '"congenital heart disease" OR "congenital anomaly" OR "congenital anomalies" OR "birth defect" OR "birth defects" OR "neural tube defect" OR "neural tube defects" OR "cleft lip" OR "Down syndrome" OR "congenital malformation" OR "congenital malformations"'],
  [1470, 'Oral conditions', '歯と口の病気', '口腔疾病', '구강 질환', 'Afecciones bucodentales', 'caries OR periodontitis OR "periodontal disease" OR edentulism OR "tooth loss"'],
  [1505, 'Sudden infant death syndrome', '乳幼児突然死症候群', '婴儿猝死综合征', '영아돌연사증후군', 'Síndrome de muerte súbita del lactante', '"sudden infant death"'],
  [1530, 'Road injury', '交通事故による外傷', '道路交通伤害', '교통사고 손상', 'Lesiones de tránsito', '"road traffic" OR "traffic accident" OR "traffic accidents" OR "traffic injury" OR "traffic injuries" OR "traffic crash" OR "traffic crashes" OR "motor vehicle crash" OR "motor vehicle collision"'],
  [1540, 'Poisonings', '中毒', '中毒', '중독', 'Intoxicaciones', 'poisoning OR poisonings'],
  [1550, 'Falls', '転倒・転落', '跌倒', '낙상', 'Caídas', 'falls OR "fall risk" OR "fall prevention" OR "fall-related"'],
  [1560, 'Fire, heat and hot substances', 'やけど（火・熱）', '烧伤（火、热）', '화상(불·열)', 'Quemaduras (fuego y calor)', '"burn injury" OR "burn injuries" OR "burn patients" OR "burn wound" OR "burn wounds" OR "burn care" OR "burned patients"'],
  [1570, 'Drowning', '溺水', '溺水', '익수', 'Ahogamiento', 'drowning'],
  [1610, 'Self-harm', '自殺・自傷', '自杀和自伤', '자살·자해', 'Suicidio y autolesiones', 'suicide OR suicidal OR "self-harm" OR "self-injury"'],
  [1620, 'Interpersonal violence', '他者からの暴力', '人际暴力', '대인 폭력', 'Violencia interpersonal', 'homicide OR "interpersonal violence" OR "intimate partner violence" OR "gun violence" OR "firearm injury" OR "firearm injuries" OR "violent injury"'],
];

export const meta = {
  id: 'burden-vs-research',
  order: 80,
  dataVersion: 1,
  title: L('病気の重さと研究の量のずれ', 'Disease Burden vs. Research Effort', '疾病负担与研究数量的错位', '질병 부담과 연구량의 어긋남', 'Carga de enfermedad frente a esfuerzo de investigación'),
  tagline: L(
    '世界の健康をどれだけ奪っている病気か（WHO の推計）と、その病気についての論文の数を並べ、重さに比べて研究されていない病気・されすぎている病気を出す。',
    'How much health each disease takes from the world (WHO estimates) next to how many papers study it: which diseases are under-researched for their burden, and which get far more attention.',
    '把每种疾病夺走的健康（WHO 估计）与研究它的论文数量并列，找出相对负担研究不足和研究过多的疾病。',
    '각 질병이 세계에서 빼앗는 건강(WHO 추정)과 그 병을 다룬 논문 수를 나란히 놓고, 부담에 비해 연구가 적은 병과 지나치게 많은 병을 찾는다.',
    'Cuánta salud quita cada enfermedad al mundo (estimaciones de la OMS) frente a cuántos artículos la estudian: qué enfermedades se investigan poco para su carga y cuáles reciben mucha más atención.'),
  sources: [
    { name: 'WHO Global Health Estimates (CC BY-NC-SA 3.0 IGO)', url: 'https://www.who.int/data/global-health-estimates' },
    { name: 'OpenAlex (CC0)', url: 'https://openalex.org/' },
  ],
  method: L(
    '病気の重さは WHO の世界保健推計（GHE）の DALY（障害調整生存年：早く亡くなって失った年数と、障害を抱えて過ごした年数の合計）。最新の年について、WHO が推計を出している国の値を全部足した。論文の数は OpenAlex で主要な学術誌（is_core）に載った論文（type:article）のうち、直近3年に出版され、タイトルにその病気を表す英語の語句（例：乳がんは "breast cancer" または "breast carcinoma"）を含むもの。「研究の比率」＝その病気の論文が全対象の論文に占める割合÷その病気の DALY が全対象の DALY に占める割合。1なら重さに見合った量、1より小さいほど重さに比べて研究が少ない。1本の論文が2つの病気の語句を含めば両方に数える。タイトルの語句で数えるため、病名が出てこない研究（原因となる危険因子の研究など）は数えない。WHO の「その他の〜」のまとめ枠と、急性B型・C型肝炎（重さの大半が肝硬変・肝がんの側に計上される）、高血圧性心疾患（高血圧そのものの研究はタイトルに心疾患の名が出ず、対応づけられない）、自然災害・集団的暴力などは対応する語句を決められないので除いた。比の順位は、世界の DALY が100万以上で論文が30本以上の病気だけ。日本の表は、日本の DALY と、日本の機関に所属する著者がいる論文（OpenAlex の著者の所属国）で同じように計算した（DALY 2万以上）。',
    'Burden is WHO Global Health Estimates (GHE) DALYs (disability-adjusted life years: years lost to early death plus years lived with disability), summed over all countries WHO estimates, for the latest year. Papers are OpenAlex articles (type:article) in core journals (is_core) from the last three years whose title contains English terms for the condition (e.g. breast cancer = "breast cancer" or "breast carcinoma"). "Research ratio" = the condition\'s share of all counted papers ÷ its share of all counted DALYs. 1 means research in proportion to burden; below 1 means less research than its burden. A paper whose title names two conditions counts for both. Because titles are matched, research that never names the disease (e.g. on risk factors) is not counted. WHO "other …" residual groups, acute hepatitis B and C (most of their burden is booked under cirrhosis and liver cancer), hypertensive heart disease (research on hypertension itself rarely names the heart disease in the title), natural disasters and collective violence are excluded because no matching terms can be defined. Ratio rankings include only conditions with at least 1 million DALYs worldwide and 30 papers. The Japan table uses Japan\'s DALYs and papers with at least one author at a Japanese institution (DALYs ≥ 20,000).',
    '疾病负担采用 WHO 全球卫生估计（GHE）的伤残调整生命年（DALY：过早死亡损失的年数加上带病残生活的年数），取最新年份，对 WHO 有估计的所有国家求和。论文数为 OpenAlex 中主要期刊（is_core）的论文（type:article），限近3年出版、标题含该疾病英文词语（如乳腺癌为 "breast cancer" 或 "breast carcinoma"）。“研究比率”＝该疾病论文占全部统计论文的比例÷该疾病 DALY 占全部统计 DALY 的比例。等于1表示研究量与负担相称，小于1表示相对负担研究偏少。标题同时含两种疾病的论文两边都计。因按标题词语计数，不提及病名的研究（如危险因素研究）不计。WHO 的“其他……”汇总类、急性乙肝和丙肝（其负担大多计入肝硬化和肝癌）、高血压性心脏病（高血压本身的研究标题中很少出现该心脏病名）、自然灾害和集体暴力等因无法确定对应词语而排除。比率排名仅含全球 DALY 不少于100万且论文不少于30篇的疾病。日本表使用日本的 DALY 和至少有一位日本机构作者的论文，计算方法相同（DALY 2万以上）。',
    '질병 부담은 WHO 세계보건추정(GHE)의 DALY(장애보정생존연수: 일찍 사망해 잃은 햇수와 장애를 안고 산 햇수의 합)로, 최신 연도에 WHO가 추정한 모든 나라의 값을 더했습니다. 논문 수는 OpenAlex에서 주요 학술지(is_core)에 실린 논문(type:article) 중 최근 3년에 출판되고 제목에 그 병을 뜻하는 영어 어구(예: 유방암은 "breast cancer" 또는 "breast carcinoma")가 들어간 것입니다. “연구 비율” = 그 병의 논문이 전체 대상 논문에서 차지하는 비율 ÷ 그 병의 DALY가 전체 대상 DALY에서 차지하는 비율. 1이면 부담에 걸맞은 양, 1보다 작을수록 부담에 비해 연구가 적습니다. 제목에 두 병이 나오면 양쪽에 셉니다. 제목 어구로 세므로 병명이 나오지 않는 연구(위험 요인 연구 등)는 세지 않습니다. WHO의 “기타 …” 묶음, 급성 B형·C형 간염(부담 대부분이 간경변·간암 쪽에 계상), 고혈압성 심장병(고혈압 자체 연구는 제목에 심장병 이름이 잘 나오지 않음), 자연재해·집단 폭력 등은 대응 어구를 정할 수 없어 뺐습니다. 비율 순위는 세계 DALY 100만 이상, 논문 30편 이상인 병만. 일본 표는 일본의 DALY와 일본 기관 소속 저자가 있는 논문으로 같은 방식으로 계산했습니다(DALY 2만 이상).',
    'La carga son los AVAD (años de vida ajustados por discapacidad: años perdidos por muerte prematura más años vividos con discapacidad) de las Estimaciones Mundiales de Salud (GHE) de la OMS, sumados para todos los países que estima la OMS, en el último año. Los artículos son trabajos de OpenAlex (type:article) en revistas principales (is_core) de los últimos tres años cuyo título contiene términos en inglés de la enfermedad (p. ej., cáncer de mama = "breast cancer" o "breast carcinoma"). «Ratio de investigación» = cuota de la enfermedad en los artículos contados ÷ su cuota en los AVAD contados. 1 = investigación proporcional a la carga; menos de 1 = menos investigación que su carga. Un artículo cuyo título nombra dos enfermedades cuenta para ambas. Como se buscan títulos, no se cuenta la investigación que no nombra la enfermedad (p. ej., sobre factores de riesgo). Se excluyen los grupos residuales «otras …» de la OMS, la hepatitis B y C agudas (la mayor parte de su carga se asigna a cirrosis y cáncer de hígado), la cardiopatía hipertensiva (la investigación sobre la hipertensión rara vez nombra la cardiopatía en el título), los desastres naturales y la violencia colectiva, porque no se pueden definir términos. Los rankings de ratio incluyen solo enfermedades con al menos 1 millón de AVAD en el mundo y 30 artículos. La tabla de Japón usa los AVAD de Japón y los artículos con al menos un autor de una institución japonesa (AVAD ≥ 20.000).'),
};

const T = 'type:article,primary_location.source.is_core:true';

async function whoRows(filter, select) {
  const q = new URLSearchParams({ $filter: filter, $select: select });
  const j = await getJSON(`${WHO}?${q}`);
  if (j['@odata.nextLink']) throw Object.assign(new Error('WHO の応答が分割された（取得漏れの恐れ）'), { fatal: true });
  return j.value || [];
}

export async function collect() {
  log('WHO years');
  const ys = await getJSON(`${WHO}?${new URLSearchParams({ $apply: 'groupby((DIM_YEAR_CODE))' })}`);
  const year = Math.max(...(ys.value || []).map(x => x.DIM_YEAR_CODE));
  if (!(year >= 2019)) throw new Error(`WHO の最新年が読めない: ${year}`);
  log('WHO GHE', year);
  const codes = CAUSES.map(c => c[0]).concat([0]);
  const rows = await whoRows(`DIM_YEAR_CODE eq ${year} and DIM_AGEGROUP_CODE eq 'TOTAL' and DIM_SEX_CODE eq 'TOTAL' and (FLAG_RANKABLE eq 1 or DIM_GHECAUSE_CODE eq 0)`, 'DIM_COUNTRY_CODE,DIM_GHECAUSE_CODE,VAL_DALY_COUNT_NUMERIC,VAL_DTHS_COUNT_NUMERIC');
  const world = {}, jp = {}, countries = new Set();
  for (const r of rows) {
    const c = r.DIM_GHECAUSE_CODE;
    if (!codes.includes(c)) continue;
    countries.add(r.DIM_COUNTRY_CODE);
    world[c] ||= { daly: 0, deaths: 0 };
    world[c].daly += r.VAL_DALY_COUNT_NUMERIC || 0;
    world[c].deaths += r.VAL_DTHS_COUNT_NUMERIC || 0;
    if (r.DIM_COUNTRY_CODE === 'JPN') jp[c] = { daly: r.VAL_DALY_COUNT_NUMERIC || 0, deaths: r.VAL_DTHS_COUNT_NUMERIC || 0 };
  }
  const Y2 = new Date().getUTCFullYear() - 1, Y1 = Y2 - 2;
  const papers = {}, papersJP = {};
  for (const [code, en, , , , , q] of CAUSES) {
    log('papers', en);
    // 1回の呼び出しで、全体の件数（meta.count）と国別の件数（group_by）を両方取る。
    // 検索語の OR が6個以上だと OpenAlex は1秒に1〜2回までなので間をあける
    const j = await getJSON(oaUrl({ filter: `publication_year:${Y1}-${Y2},${T},title.search:${q}`, group_by: 'authorships.countries', per_page: 200 }));
    papers[code] = j.meta?.count ?? null;
    if (papers[code] == null) papers[code] = await oaCount(`publication_year:${Y1}-${Y2},${T},title.search:${q}`);
    papersJP[code] = (j.group_by || []).find(x => /\/JP$|^JP$/.test(x.key))?.count ?? 0;
    await sleep(800);
  }
  return { year, countries: countries.size, years: [Y1, Y2], world, jp, papers, papersJP };
}

export async function mock() {
  const world = { 0: { daly: 2.9e9, deaths: 6.1e7 } }, jp = { 0: { daly: 3.6e7, deaths: 1.5e6 } }, papers = {}, papersJP = {};
  CAUSES.forEach(([c], i) => {
    world[c] = { daly: 2e5 + (i * 7919 % 97) * 3e5, deaths: 1e4 + i * 1000 };
    jp[c] = { daly: 5e3 + (i * 31 % 53) * 2e4, deaths: 100 + i * 10 };
    papers[c] = 20 + (i * 104729 % 89) * 600;
    papersJP[c] = Math.round(papers[c] * (0.02 + (i % 7) * 0.006));
  });
  return { year: 2023, countries: 183, years: [2023, 2025], world, jp, papers, papersJP };
}

function table(raw, dalyMap, paperMap, minDaly) {
  const items = CAUSES.map(([code, en, ja, zh, ko, es]) => ({ code, name: { ja, en, zh, ko, es }, daly: dalyMap[code]?.daly || 0, deaths: dalyMap[code]?.deaths || 0, papers: paperMap[code] ?? null }))
    .filter(x => x.papers != null && x.daly > 0);
  const sumD = items.reduce((s, x) => s + x.daly, 0), sumP = items.reduce((s, x) => s + x.papers, 0);
  return items.map(x => {
    const dShare = x.daly / sumD * 100, pShare = x.papers / (sumP || 1) * 100;
    const ok = x.daly >= minDaly && x.papers >= MIN_PAPERS;
    return {
      key: String(x.code), cause: x.name,
      dalyM: round(x.daly / 1e6, 2), dalyK: round(x.daly / 1e3, 0), dalyShare: round(dShare, 2), deathsK: round(x.deaths / 1e3, 1),
      papers: x.papers, paperShare: round(pShare, 2),
      ratio: ok ? round(pShare / dShare, 2) : null,
      perM: x.daly > 0 ? round(x.papers / (x.daly / 1e6), 0) : null,
    };
  });
}

export function build(raw) {
  const [Y1, Y2] = raw.years;
  const W = table(raw, raw.world, raw.papers, MIN_DALY_WORLD);
  const J = table(raw, raw.jp, raw.papersJP, MIN_DALY_JP);
  const ranked = W.filter(r => r.ratio != null), rankedJ = J.filter(r => r.ratio != null);
  const totalDaly = raw.world[0]?.daly || 0;
  const coveredDaly = W.reduce((s, r) => s + r.dalyM * 1e6, 0);
  const coverage = round(coveredDaly / (totalDaly || 1) * 100, 1);
  const totalPapers = W.reduce((s, r) => s + r.papers, 0);

  const cC = { key: 'cause', type: 'i18n', label: L('病気・けが', 'Condition', '疾病/伤害', '질병·손상', 'Enfermedad o lesión') };
  const cR = { key: 'ratio', type: 'num', digits: 2, label: L('研究の比率（1＝重さ相応）', 'Research ratio (1 = in line)', '研究比率（1＝相称）', '연구 비율(1=부담 상응)', 'Ratio de investigación (1 = acorde)') };
  const cDS = { key: 'dalyShare', type: 'pct', digits: 2, label: L('病気の重さの割合（DALY）', 'Share of burden (DALYs)', '负担占比（DALY）', '부담 비율(DALY)', 'Cuota de carga (AVAD)') };
  const cPS = { key: 'paperShare', type: 'pct', digits: 2, label: L('論文の割合', 'Share of papers', '论文占比', '논문 비율', 'Cuota de artículos') };
  const cD = { key: 'dalyM', type: 'num', digits: 1, noOutlier: true, label: L(`DALY（百万、${raw.year}年）`, `DALYs (millions, ${raw.year})`, `DALY（百万，${raw.year}年）`, `DALY(백만, ${raw.year}년)`, `AVAD (millones, ${raw.year})`) };
  const cDK = { key: 'dalyK', type: 'num', noOutlier: true, label: L(`DALY（千、${raw.year}年）`, `DALYs (thousands, ${raw.year})`, `DALY（千，${raw.year}年）`, `DALY(천, ${raw.year}년)`, `AVAD (miles, ${raw.year})`) };
  const cP = { key: 'papers', type: 'num', noOutlier: true, label: L(`論文数（${Y1}〜${Y2}年）`, `Papers (${Y1}–${Y2})`, `论文数（${Y1}–${Y2}年）`, `논문 수(${Y1}~${Y2}년)`, `Artículos (${Y1}–${Y2})`) };
  const cPM = { key: 'perM', type: 'num', noOutlier: true, label: L('DALY 100万あたりの論文数', 'Papers per million DALYs', '每百万DALY论文数', 'DALY 100만당 논문 수', 'Artículos por millón de AVAD') };
  const cols = [cC, cR, cDS, cPS, cD, cP];
  const copy = a => a.map(r => ({ ...r }));
  return {
    period: L(`病気の重さ ${raw.year}年 / 論文 ${Y1}〜${Y2}年`, `Burden ${raw.year} / papers ${Y1}–${Y2}`, `疾病负担 ${raw.year}年 / 论文 ${Y1}–${Y2}年`, `질병 부담 ${raw.year}년 / 논문 ${Y1}~${Y2}년`, `Carga ${raw.year} / artículos ${Y1}–${Y2}`),
    stats: { year: raw.year, Y1, Y2, countries: raw.countries, causes: W.length, ranked: ranked.length, totalDalyM: round(totalDaly / 1e6, 0), coverage, totalPapers },
    views: [
      { id: 'under', title: L('重さに比べて研究が少ない病気', 'Under-researched for their burden', '相对负担研究最少的疾病', '부담에 비해 연구가 적은 병', 'Poco investigadas para su carga'),
        desc: L(`世界の DALY に占める割合に比べて、論文に占める割合が小さい順。対象 ${W.length} の病気・けがで世界の DALY の ${coverage}% を占める。`, `Ordered by how small their share of papers is relative to their share of world DALYs. The ${W.length} conditions covered account for ${coverage}% of world DALYs.`, `按论文占比相对全球 DALY 占比从小到大排序。所含 ${W.length} 种疾病/伤害占全球 DALY 的 ${coverage}%。`, `세계 DALY 비율에 비해 논문 비율이 작은 순. 대상 ${W.length}개 질병·손상이 세계 DALY의 ${coverage}%를 차지.`, `Ordenadas por lo pequeña que es su cuota de artículos frente a su cuota de AVAD mundiales. Las ${W.length} enfermedades cubiertas suman el ${coverage}% de los AVAD mundiales.`),
        columns: cols, rows: copy(ranked), sort: { key: 'ratio', dir: 1 } },
      { id: 'over', title: L('重さに比べて研究が多い病気', 'Most researched for their burden', '相对负担研究最多的疾病', '부담에 비해 연구가 많은 병', 'Más investigadas para su carga'),
        desc: L('論文に占める割合が、世界の DALY に占める割合より大きい順。', 'Ordered by how much their share of papers exceeds their share of world DALYs.', '按论文占比超出全球 DALY 占比的程度从大到小排序。', '논문 비율이 세계 DALY 비율보다 큰 순.', 'Ordenadas por cuánto supera su cuota de artículos a su cuota de AVAD mundiales.'),
        columns: cols, rows: copy(ranked), sort: { key: 'ratio', dir: -1 } },
      { id: 'burden', title: L('世界で重い病気の順（論文の数つき）', 'Heaviest burden worldwide, with paper counts', '全球负担最重的疾病（附论文数）', '세계에서 부담이 큰 병 순(논문 수 포함)', 'Mayor carga mundial, con número de artículos'),
        desc: L(`WHO が推計した ${raw.countries} か国の DALY の合計が大きい順。`, `Ordered by total DALYs across the ${raw.countries} countries WHO estimates.`, `按 WHO 估计的 ${raw.countries} 个国家 DALY 合计从大到小排序。`, `WHO가 추정한 ${raw.countries}개국 DALY 합계가 큰 순.`, `Ordenadas por AVAD totales en los ${raw.countries} países que estima la OMS.`),
        columns: [cC, cD, cDS, cP, cPS, cPM], rows: copy(W), sort: { key: 'dalyM', dir: -1 } },
      { id: 'japan', title: L('日本：病気の重さと日本の研究', 'Japan: burden vs. Japanese research', '日本：疾病负担与日本的研究', '일본: 질병 부담과 일본의 연구', 'Japón: carga frente a investigación japonesa'),
        desc: L('日本の DALY に占める割合に比べて、日本の機関の著者がいる論文に占める割合が小さい順。', 'Ordered by how small the share of papers with a Japan-based author is relative to the share of Japan\'s DALYs.', '按日本机构作者论文占比相对日本 DALY 占比从小到大排序。', '일본 DALY 비율에 비해 일본 기관 저자 논문 비율이 작은 순.', 'Ordenadas por lo pequeña que es la cuota de artículos con autor en Japón frente a la cuota de AVAD de Japón.'),
        columns: [cC, cR, cDS, cPS, cDK, cP], rows: copy(rankedJ), sort: { key: 'ratio', dir: 1 } },
    ],
  };
}

export function selfCheck(out, add) {
  const s = out.stats;
  if (!(s.totalDalyM > 1500 && s.totalDalyM < 5000)) add('error', `世界の DALY 合計 ${s.totalDalyM} 百万が不自然（例年 約25〜30億）。WHO の取得を疑う`);
  if (!(s.countries >= 150)) add('error', `WHO の国が ${s.countries} しかない`);
  if (!(s.coverage > 50 && s.coverage <= 100)) add('error', `対象の病気が世界の DALY の ${s.coverage}% しか占めない（または100%超）。死因コードの対応を疑う`);
  if (!(s.ranked >= 50)) add('error', `比の順位に入る病気が ${s.ranked} しかない`);
  const b = out.views.find(v => v.id === 'burden').rows;
  const zero = b.filter(r => !r.papers).length;
  if (zero > 3) add('warn', `論文 0 本の病気が ${zero} 件。検索語の誤りを疑う`);
  const j = out.views.find(v => v.id === 'japan').rows;
  if (j.length && b.length && j.reduce((s, r) => s + r.papers, 0) >= b.reduce((s, r) => s + r.papers, 0)) add('error', '日本の論文数が世界の論文数以上になっている。国別の集計を疑う');
  const jbc = j.find(r => r.key === '700');
  if (jbc && !(jbc.papers > 100)) add('error', `日本の乳がんの論文が ${jbc.papers} 本しかない。国別の集計が効いていない疑い`);
  const bc = b.find(r => r.key === '700');
  if (bc && !(bc.papers > 5000)) add('error', `乳がんの論文が ${bc.papers} 本しかない。検索が効いていない疑い`);
}

export function headlines(out) {
  const h = { ja: [], en: [], zh: [], ko: [], es: [] };
  const u = out.views[0].rows[0], o = out.views[1].rows[0], j = out.views[3].rows[0];
  if (!u || !o) return h;
  const n = (x, l) => x.cause[l];
  h.ja.push(`重さに比べて最も研究が少ないのは「${n(u, 'ja')}」。世界の DALY の ${u.dalyShare}% を占めるのに、論文は ${u.paperShare}%。`);
  h.en.push(`Most under-researched for its burden: ${n(u, 'en')} — ${u.dalyShare}% of world DALYs but ${u.paperShare}% of papers.`);
  h.zh.push(`相对负担研究最少的是“${n(u, 'zh')}”：占全球 DALY 的 ${u.dalyShare}%，论文仅占 ${u.paperShare}%。`);
  h.ko.push(`부담에 비해 연구가 가장 적은 병은 “${n(u, 'ko')}”. 세계 DALY의 ${u.dalyShare}%인데 논문은 ${u.paperShare}%.`);
  h.es.push(`La más infrainvestigada para su carga: ${n(u, 'es')}, con el ${u.dalyShare}% de los AVAD mundiales y el ${u.paperShare}% de los artículos.`);
  h.ja.push(`逆に「${n(o, 'ja')}」は重さの ${o.ratio} 倍の割合で論文が出ている。`);
  h.en.push(`At the other end, ${n(o, 'en')} gets ${o.ratio}× the paper share its burden would suggest.`);
  h.zh.push(`相反，“${n(o, 'zh')}”的论文占比是其负担占比的 ${o.ratio} 倍。`);
  h.ko.push(`반대로 “${n(o, 'ko')}”의 논문 비율은 부담 비율의 ${o.ratio}배.`);
  h.es.push(`En el otro extremo, ${n(o, 'es')} recibe ${o.ratio} veces la cuota de artículos que correspondería a su carga.`);
  if (j) {
    h.ja.push(`日本で重さに比べて研究が少ないのは「${n(j, 'ja')}」（日本の DALY の ${j.dalyShare}%、日本の論文の ${j.paperShare}%）。`);
    h.en.push(`In Japan, the most under-researched for its burden is ${n(j, 'en')} (${j.dalyShare}% of Japan's DALYs, ${j.paperShare}% of Japanese papers).`);
    h.zh.push(`在日本，相对负担研究最少的是“${n(j, 'zh')}”（占日本 DALY 的 ${j.dalyShare}%，日本论文的 ${j.paperShare}%）。`);
    h.ko.push(`일본에서 부담에 비해 연구가 가장 적은 병은 “${n(j, 'ko')}”(일본 DALY의 ${j.dalyShare}%, 일본 논문의 ${j.paperShare}%).`);
    h.es.push(`En Japón, la más infrainvestigada para su carga es ${n(j, 'es')} (${j.dalyShare}% de los AVAD de Japón, ${j.paperShare}% de los artículos japoneses).`);
  }
  return h;
}
