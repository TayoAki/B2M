// Written by scripts/fit-body-model.py from the ANSUR II survey. Do not edit.
const model = {
  "source": "ANSUR II male public data (US Army, 2012), n=4082",
  "units": "cm and kg",
  "photo": {
    "chest": {
      "inputs": [
        "width",
        "depth",
        "heightCm",
        "weightKg"
      ],
      "coef": [
        1.17884,
        1.67738,
        -0.14522,
        0.2179,
        36.03784
      ]
    },
    "waist": {
      "inputs": [
        "width",
        "depth",
        "heightCm",
        "weightKg"
      ],
      "coef": [
        1.52483,
        1.50684,
        -0.04733,
        0.07604,
        10.26285
      ]
    },
    "hips": {
      "inputs": [
        "width",
        "depth",
        "heightCm",
        "weightKg"
      ],
      "coef": [
        1.50128,
        0.77263,
        -0.05464,
        0.17231,
        25.91239
      ]
    },
    "neck": {
      "inputs": [
        "chest",
        "heightCm",
        "weightKg"
      ],
      "coef": [
        0.07267,
        -0.06394,
        0.11759,
        33.24369
      ]
    }
  },
  "basics": {
    "chest": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.1955,
        0.12142,
        1.56623,
        17.78909
      ]
    },
    "waist": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.08775,
        0.25591,
        1.68558,
        10.09373
      ]
    },
    "hips": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.25974,
        0.1219,
        1.28751,
        10.26514
      ]
    },
    "neck": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.04582,
        0.02779,
        0.42149,
        17.67142
      ]
    },
    "sleeve": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.34167,
        0.02011,
        -0.06801,
        -0.52869
      ]
    },
    "shoulders": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.17912,
        -0.0317,
        0.28154,
        5.02591
      ]
    },
    "inseam": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.55622,
        -0.01305,
        -0.10558,
        -16.34314
      ]
    },
    "crotchHeight": {
      "inputs": [
        "heightCm",
        "weightKg",
        "bmi"
      ],
      "coef": [
        0.59719,
        -0.01544,
        -0.07344,
        -16.93187
      ]
    }
  },
  "lengths": {
    "sleeve": {
      "inputs": [
        "armJoints",
        "heightCm"
      ],
      "coef": [
        0.92761,
        0.0239,
        -0.83087
      ]
    }
  },
  "accuracy_cm": {
    "chest": {
      "ellipse": 20.4,
      "basics": 2.52,
      "photo": 1.68,
      "photoNoisy1cm": 2.32
    },
    "waist": {
      "ellipse": 4.85,
      "basics": 3.49,
      "photo": 1.19,
      "photoNoisy1cm": 2.09
    },
    "hips": {
      "ellipse": 8.34,
      "basics": 2.04,
      "photo": 1.17,
      "photoNoisy1cm": 1.75
    },
    "neck": {
      "photo": 1.15,
      "basics": 1.16
    },
    "sleeve": {
      "photo": 0.66,
      "basics": 1.45
    },
    "shoulders": {
      "basics": 1.13
    },
    "inseam": {
      "basics": 1.89
    },
    "crotchHeight": {
      "basics": 1.84
    }
  },
  "shouldersOverBack": 1.11
};

export default model;
